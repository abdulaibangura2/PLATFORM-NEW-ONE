from pathlib import Path
from urllib.parse import urlsplit
import certifi

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from psycopg.conninfo import conninfo_to_dict, make_conninfo

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT.parent / 'server' / '.env', ROOT / '.env'),
        extra='ignore', env_file_encoding='utf-8',
    )
    database_url: SecretStr
    legacy_api_url: str = 'http://127.0.0.1:3001'
    admin_origins: str = 'http://localhost:5173,http://127.0.0.1:5173'
    @field_validator('legacy_api_url')
    @classmethod
    def trusted_upstream(cls, value):
        parsed = urlsplit(value)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username:
            raise ValueError('Set a valid server-only legacy API URL')
        if parsed.scheme != 'https' and parsed.hostname not in ('127.0.0.1', 'localhost'):
            raise ValueError('Remote authentication upstream requires HTTPS')
        return value.rstrip('/')

    def connection_string(self):
        values = conninfo_to_dict(self.database_url.get_secret_value())
        # Never allow URL query parameters to disable TLS.
        if values.get('sslmode') in ('disable', 'allow', 'prefer'):
            raise ValueError('DATABASE_URL must require SSL')
        values['sslmode'] = 'verify-full'
        values.setdefault('sslrootcert', certifi.where())
        values['connect_timeout'] = '15'
        return make_conninfo(**values)

    def origins(self):
        origins = [origin.strip() for origin in self.admin_origins.split(',') if origin.strip()]
        if '*' in origins:
            raise ValueError('Configure explicit admin origins, not a wildcard')
        return origins
