export type TenantUser = {
  id: string;
  email: string;
  full_name: string | null;
  role: "client_admin" | "client_user" | "praxis_admin";
  suspended_at: string | null;
  last_sign_in_at: string | null;
};

/** What the Users table shows beside the role: a suspension wins over "never signed in". */
export function tenantUserStatus(user: TenantUser): "Active" | "Suspended" | "Invited" {
  if (user.suspended_at) return "Suspended";
  if (!user.last_sign_in_at) return "Invited";
  return "Active";
}
