"""Compile a single Java source and discover its actual main class without executing it."""
import pathlib
import re
import subprocess


def compile_java(source, root):
    # Ignore comments and literals when locating the public top-level type.
    clean = re.sub(r'//[^\n]*|/\*[\s\S]*?\*/|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', ' ', source)
    public = re.search(r'\bpublic\s+(?:(?:final|abstract|sealed|strictfp|non-sealed)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)', clean)
    path = root / ((public.group(1) if public else 'Main') + '.java')
    path.write_text(source, encoding='utf-8')
    result = subprocess.run(['javac','-g','-d',str(root),str(path)],capture_output=True,timeout=12)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors='replace')[:4096])
    candidates = []
    for file in sorted(root.rglob('*.class')):
        name = '.'.join(file.relative_to(root).with_suffix('').parts)
        result = subprocess.run(['javap','-classpath',str(root),name],capture_output=True,text=True,timeout=4)
        if re.search(r'public static void main\(java\.lang\.String(?:\[\]|\.\.\.)\);',result.stdout):
            candidates.append(name)
    if len(candidates) != 1:
        raise RuntimeError('Expected exactly one public static void main(String[] args); found: '+', '.join(candidates))
    return candidates[0]
