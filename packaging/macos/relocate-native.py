"""Rewrite only known build-prefix dylib references to adjacent package paths."""
import os
from pathlib import Path
import subprocess
import sys

def relocate(root):
    root=Path(root).resolve()
    for path in root.rglob("*"):
        if path.is_symlink() or not path.is_file(): continue
        kind=subprocess.check_output(["/usr/bin/file","-b",str(path)],text=True)
        if "Mach-O" not in kind: continue
        lines=subprocess.check_output(["/usr/bin/otool","-L",str(path)],text=True).splitlines()[1:]
        dylib="dynamically linked shared library" in kind
        for line in lines[1:] if dylib else lines:
            name=line.strip().split(" (compatibility version")[0]
            # macOS /var may be an alias for /private/var and ld normalizes
            # duplicated slashes. Resolve only local absolute build paths.
            canonical=Path(name).resolve() if name.startswith("/") else None
            if canonical is not None and canonical.is_relative_to(root):
                relative=os.path.relpath(canonical,path.parent)
                subprocess.run(["/usr/bin/install_name_tool","-change",name,"@loader_path/"+relative,str(path)],check=True)
            elif name.startswith("/") and not name.startswith(("/usr/lib/","/System/Library/")):
                raise ValueError("Unreviewed external runtime dependency: "+name)
        if dylib:
            subprocess.run(["/usr/bin/install_name_tool","-id","@loader_path/"+path.name,str(path)],check=True)
        subprocess.run(["/usr/bin/codesign","--force","--sign","-",str(path)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
if __name__=="__main__":
    relocate(sys.argv[1])
