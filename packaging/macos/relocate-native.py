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
        for line in lines:
            name=line.strip().split(" (compatibility version")[0]
            if name.startswith(str(root)+"/"):
                relative=os.path.relpath(name,path.parent)
                subprocess.run(["/usr/bin/install_name_tool","-change",name,"@loader_path/"+relative,str(path)],check=True)
            elif name.startswith("/") and not name.startswith(("/usr/lib/","/System/Library/")):
                raise ValueError("Unreviewed external runtime dependency: "+name)
        if "dynamically linked shared library" in kind:
            subprocess.run(["/usr/bin/install_name_tool","-id","@loader_path/"+path.name,str(path)],check=True)
if __name__=="__main__":
    relocate(sys.argv[1])
