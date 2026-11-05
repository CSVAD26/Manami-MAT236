#!/usr/bin/env python3
"""Check Project2's index or committed tree without printing sensitive values.

This is a focused guard, not a proof that arbitrary content is anonymous.
Run before committing, and review the staged diff as well.
"""
import argparse
from pathlib import Path
import re
import subprocess
import sys

PROJECT = 'assignments/Project2/'
ROOT = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip())


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def private_path(path):
    if not path.startswith(PROJECT):
        return False
    relative = path[len(PROJECT):]
    parts = Path(relative).parts
    return (any(part in {'data', 'docs', 'dist', 'raw_insta', '.openai', '__pycache__',
                         'Spotify Extended Streaming History'} for part in parts)
            or any(part.startswith('.env') for part in parts)
            or Path(relative).suffix.lower() in {'.csv', '.jsonl', '.zip', '.har', '.log'}
            or Path(relative).name.startswith('image'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ref', help='Check a commit instead of the index')
    args = parser.parse_args()
    paths = (git('ls-tree', '-r', '--name-only', '-z', args.ref) if args.ref
             else git('ls-files', '--cached', '-z')).decode().split('\0')
    secrets = []
    env = ROOT / PROJECT / '.env'
    if env.exists():
        for line in env.read_text().splitlines():
            key, separator, value = line.strip().partition('=')
            value = value.strip().strip('\"\'')
            if separator and not key.startswith('#') and len(value) >= 12:
                secrets.append(value.encode())
    issues = []
    checked = 0
    for path in filter(None, paths):
        if private_path(path):
            issues.append((path, 'private input, output or report path'))
        # Inspect all tracked files for known local secrets, including binary files.
        body = git('show', f'{args.ref}:{path}' if args.ref else f':{path}')
        if any(value in body for value in secrets):
            issues.append((path, 'matches a local environment value'))
        if not path.startswith(PROJECT):
            continue
        checked += 1
        if re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', body):
            issues.append((path, 'private key'))
        if re.search(rb'/' + rb'Users/[^/\s]+/', body):
            issues.append((path, 'personal absolute home path'))
        if re.search(rb'eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}', body):
            issues.append((path, 'possible JWT'))
    for path, reason in issues:
        print(f'FAIL: {path}: {reason}')
    print(f'Checked {checked} Project2 files; {len(issues)} issue(s). No sensitive values printed.')
    return bool(issues)


if __name__ == '__main__':
    sys.exit(main())
