"""Same-schema source upgrade with a retained complete previous workspace."""
import json
import errno
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys

from desktop import session_lock, wizard
import native_stores
import native_migration

MARKER = ".zipbot-package-source"

def checked_tree(root):
    files = {}
    for path in [root/"prisma/schema.prisma", *sorted((root/"prisma/migrations").rglob("*"))]:
        if path.is_symlink():
            raise ValueError("Unsafe migration layout; update refused.")
        if path.is_file():
            files[str(path.relative_to(root))] = path.read_bytes()
    if "prisma/schema.prisma" not in files or not any(p.startswith("prisma/migrations/") for p in files):
        raise ValueError("Missing reviewed database schema; update refused.")
    return files

def copy_private(source, destination):
    if source.is_symlink() or not source.is_file() or source.stat().st_mode & 0o077:
        raise ValueError("Unsafe private settings; update refused.")
    shutil.copy2(source,destination)

def upgrade(workspace, stage):
    base=workspace.parent
    if workspace.is_symlink() or stage.is_symlink() or workspace.name != "workspace" or stage.parent != base:
        raise ValueError("Unsafe workspace path; update refused.")
    with session_lock(workspace):
        for port in (3000,11435):
            with socket.socket() as sock:
                sock.settimeout(0.5)
                # A recently closed TCP session may leave TIME_WAIT sockets;
                # only a live listener is relevant to the source upgrade.
                if sock.connect_ex(("127.0.0.1",port)) != errno.ECONNREFUSED:
                    raise ValueError("Stop the previous ZipBot session before updating.")
        previous=wizard.local_stack.private_read(workspace/MARKER).strip()
        current=wizard.local_stack.private_read(stage/MARKER).strip()
        if previous == current:
            return "Already up to date."
        if not previous.isascii() or len(previous)!=40 or any(c not in "0123456789abcdef" for c in previous):
            raise ValueError("Unrecognized previous version.")
        old,new=checked_tree(workspace),checked_tree(stage)
        schema_changed=old!=new
        if schema_changed and not native_migration.transition(old,new):
            raise ValueError("This update changes an unreviewed database schema. Your history is untouched; a verified database backup and migration are required.")
        legacy=(workspace/wizard.local_stack.FILE).is_file()
        native=native_stores.exists(workspace)
        if legacy==native:
            raise ValueError("Custom, missing or conflicting storage identity; update refused.")
        if schema_changed and not native:
            raise ValueError("This reviewed migration is supported only for native storage. No original data changed.")
        values=wizard.local_stack.config(workspace) if legacy else native_stores.existing_values(workspace)
        wizard.local_stack.verify_app_env(workspace,values)
        copy_private(workspace/".env",stage/".env")
        if legacy:copy_private(workspace/wizard.local_stack.FILE,stage/wizard.local_stack.FILE)
        cache=workspace/".zipbot-models"
        if cache.exists() or cache.is_symlink():
            if cache.is_symlink() or not cache.is_dir() or cache.stat().st_mode & 0o077 or any(p.is_symlink() for p in cache.rglob("*")):
                raise ValueError("Unsafe model cache; update refused.")
            destination=stage/cache.name
            if sys.platform == "darwin":
                # APFS clone preserves the complete prior cache without a second
                # download. A failed clone is safe: old workspace is unchanged.
                subprocess.run(["/bin/cp","-cR",str(cache),str(destination)],check=True)
            else:
                shutil.copytree(cache,destination)
        backup=base/("previous-"+previous)
        if backup.exists() or backup.is_symlink():
            raise ValueError("Previous backup already exists. Preserve it and review the update before retrying.")
        if schema_changed:
            clone=native_migration.migrate_clone(workspace,stage,old,new,values)
            return native_migration.commit(workspace,stage,clone,previous,current)
        os.rename(workspace,backup)
        try:
            os.rename(stage,workspace)
        except BaseException:
            os.rename(backup,workspace)
            raise
        return "Updated. Your private settings, local store identity and model cache were retained. The previous workspace is backed up. Start ZipBot to continue."

def main():
    if len(sys.argv)!=3:
        return 2
    try:
        if sys.argv[1]=="--recover":
            base=Path(sys.argv[2])
            with session_lock(base/"workspace"):
                message=native_migration.recover(base)
        else:
            message=upgrade(Path(sys.argv[1]),Path(sys.argv[2]))
        print(json.dumps({"kind":"status","text":message}),flush=True)
        return 0
    except (ValueError,OSError,subprocess.SubprocessError) as exc:
        message=str(exc) if isinstance(exc,ValueError) else "Update could not finish. The previous workspace was retained."
        print(json.dumps({"kind":"error","text":message}),flush=True)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
