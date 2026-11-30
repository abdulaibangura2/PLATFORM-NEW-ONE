export async function loginState(pool, userId) {
 const {rows}=await pool.query(`SELECT
   COALESCE(a.status,'not_submitted') AS seller_status,
   EXISTS(SELECT 1 FROM marketplace.account_restrictions r WHERE r.user_id=p.user_id AND r.blocked) AS account_restricted,
   p.phone
   FROM marketplace.profiles p
   JOIN neon_auth."user" u ON u.id::text=p.user_id
   LEFT JOIN marketplace.seller_applications a ON a.user_id=p.user_id
   WHERE p.user_id=$1 AND (u.banned IS NOT TRUE OR u."banExpires"<now())`,[userId]);
 if(!rows[0]) throw Object.assign(new Error('Session expired. Please sign in again.'),{status:401});
 return rows[0];
}
