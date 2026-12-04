# stage.py <file> <hunks: comma list, 1-based, or 'all'> [drop-regex]  -> git apply --cached of the selected hunks
import subprocess, sys, re
f, sel = sys.argv[1], sys.argv[2]
inv = len(sys.argv) > 3 and sys.argv[3].startswith('!')
drop = re.compile(sys.argv[3].lstrip('!')) if len(sys.argv) > 3 else None
hit = (lambda l: not drop.search(l)) if inv else (lambda l: bool(drop.search(l)))
d = subprocess.run(['git', 'diff', '-U2', '--', f], capture_output=True).stdout.decode('utf-8')
lines = d.split('\n')
head, hunks, cur = [], [], None
for l in lines:
    if l.startswith('@@'):
        cur = [l]; hunks.append(cur)
    elif cur is None:
        head.append(l)
    else:
        cur.append(l)
pick = range(1, len(hunks) + 1) if sel == 'all' else [int(x) for x in sel.split(',')]
out = head[:]
for i in pick:
    h = hunks[i - 1]
    body = []
    for l in h[1:]:
        if drop and l.startswith('+') and hit(l):
            continue
        if drop and l.startswith('-') and hit(l):
            body.append(' ' + l[1:]); continue
        body.append(l)
    out += [h[0]] + body
patch = '\n'.join(out)
if not patch.endswith('\n'): patch += '\n'
r = subprocess.run(['git', 'apply', '--cached', '--recount', '-'], input=patch.encode('utf-8'), capture_output=True)
print(f, sel, 'OK' if r.returncode == 0 else 'FAIL ' + r.stderr.decode())
