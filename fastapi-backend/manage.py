"""Explicit, additive migration and administrator provisioning. No startup migrations."""
import argparse
import sys
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from app.config import Settings

MIGRATIONS = sorted((Path(__file__).parent / 'migrations').glob('*.sql'))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest='command', required=True)
    migrate = commands.add_parser('migrate')
    migrate.add_argument('--apply', action='store_true', help='Apply the reviewed additive SQL in one transaction')
    migrate.add_argument('--version', choices=[path.stem for path in MIGRATIONS], help='Run only this migration, leaving other pending migrations untouched')
    grant = commands.add_parser('grant-admin')
    grant.add_argument('--email', required=True)
    commands.add_parser('inspect')
    args = parser.parse_args()
    migrations = [path for path in MIGRATIONS if not args.version or path.stem == args.version] if args.command == 'migrate' else []
    if args.command == 'migrate' and not args.apply:
        for migration in migrations:
            print(migration.read_text(encoding='utf-8'))
        print('Review SQL above, then rerun migrate --apply. No changes made.')
        return
    with psycopg.connect(Settings().connection_string(), row_factory=dict_row) as conn:
        if args.command in ('migrate', 'inspect'):
            required = {
                ('marketplace', 'profiles'): {'user_id', 'email', 'name', 'role', 'phone', 'business_name'},
                ('marketplace', 'sessions'): {'token_hash', 'user_id', 'otp_verified', 'expires_at'},
                ('neon_auth', 'user'): {'id', 'emailVerified', 'banned', 'banExpires'},
            }
            for (schema, table), columns in required.items():
                found = conn.execute('SELECT column_name FROM information_schema.columns WHERE table_schema=%s AND table_name=%s', (schema, table)).fetchall()
                if not columns.issubset({c['column_name'] for c in found}):
                    raise RuntimeError('Existing schema differs from reviewed schema; no migration applied.')
            if args.command == 'inspect':
                print('Existing marketplace session and Neon Auth schema verified. No data changed.')
            else:
                conn.execute('SELECT pg_advisory_xact_lock(773198421)')
                for migration in migrations:
                    applied = conn.execute("SELECT to_regclass('marketplace.api_migrations') AS name").fetchone()['name']
                    if applied and conn.execute('SELECT 1 FROM marketplace.api_migrations WHERE version=%s', (migration.stem,)).fetchone():
                        continue
                    conn.execute(migration.read_text(encoding='utf-8'))
                    conn.execute('INSERT INTO marketplace.api_migrations(version) VALUES(%s) ON CONFLICT DO NOTHING', (migration.stem,))
                print('Additive API migrations applied. Existing auth/users/products preserved.')
        else:
            rows = conn.execute('''SELECT p.user_id FROM marketplace.profiles p JOIN neon_auth."user" u
                ON u.id::text=p.user_id WHERE lower(p.email)=lower(%s) AND u.banned IS NOT TRUE''', (args.email.strip(),)).fetchall()
            if len(rows) != 1:
                raise RuntimeError('Exactly one existing non-banned account must match. No grant made.')
            conn.execute("INSERT INTO marketplace.role_assignments(user_id,role,granted_by) VALUES(%s,'admin','server-cli') ON CONFLICT(user_id) DO NOTHING", (rows[0]['user_id'],))
            print('Administrator access granted to the selected existing account. Login still requires its existing OTP-verified session. No password changed.')


if __name__ == '__main__':
    try:
        main()
    except (psycopg.Error, RuntimeError, ValueError) as exc:
        print(f'Operation failed ({type(exc).__name__}, SQLSTATE {getattr(exc, "sqlstate", None)}). No credentials logged.', file=sys.stderr)
        sys.exit(1)
