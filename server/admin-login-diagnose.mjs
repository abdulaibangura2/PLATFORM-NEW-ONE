import { pool } from './config.mjs';

try {
  if (process.argv[2]) {
    const { rows } = await pool.query(`
      SELECT p.email,
        coalesce(p.password_hash,'')<>'' AS has_saved_password,
        EXISTS(SELECT 1 FROM marketplace.role_assignments r WHERE r.user_id=p.user_id AND r.role='admin') AS is_admin,
        u.id IS NOT NULL AS provider_account_exists,
        u."emailVerified" AS provider_email_verified,
        (u.banned IS TRUE AND (u."banExpires" IS NULL OR u."banExpires">now())) AS is_banned
      FROM marketplace.profiles p
      LEFT JOIN neon_auth."user" u ON u.id::text=p.user_id
      WHERE lower(p.email)=lower($1)
    `, [process.argv[2].trim()]);
    console.log({ matching_accounts: rows });
  } else {
  const { rows } = await pool.query(`
    SELECT count(*)::int AS admins,
      count(*) FILTER (WHERE coalesce(p.password_hash,'')='')::int AS admins_without_saved_password,
      count(*) FILTER (WHERE u."emailVerified" IS TRUE)::int AS verified_admins,
      count(*) FILTER (WHERE u.banned IS TRUE AND (u."banExpires" IS NULL OR u."banExpires">now()))::int AS banned_admins
    FROM marketplace.role_assignments r
    JOIN marketplace.profiles p ON p.user_id=r.user_id
    LEFT JOIN neon_auth."user" u ON u.id::text=p.user_id
    WHERE r.role='admin'
  `);
  console.log(rows[0]);
  }
} catch (error) {
  console.error('Admin diagnostic failed:', error.code || error.name);
  process.exitCode = 1;
} finally {
  await pool.end();
}
