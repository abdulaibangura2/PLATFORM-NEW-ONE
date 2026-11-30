from fastapi import Request
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def build_pool(settings):
    return ConnectionPool(settings.connection_string(), min_size=1, max_size=5,
                          open=False, kwargs={'row_factory': dict_row},
                          timeout=15, configure=configure,
                          check=ConnectionPool.check_connection)


def configure(connection):
    # Bound queries and lock waits. Never log SQL parameters or connection strings.
    connection.execute("SET statement_timeout = '15s'")
    connection.execute("SET lock_timeout = '5s'")
    connection.commit()


def connection(request: Request):
    with request.app.state.pool.connection() as conn:
        yield conn
