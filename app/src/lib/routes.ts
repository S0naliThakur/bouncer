/** Every page path, defined once. Navigation order is the order of `navigation`. */
export const routes = {
  home: "/",
  activity: "/activity",
  activityBefore: (id: string) => `/activity?before=${encodeURIComponent(id)}`,
  guests: "/guests",
  agent: "/agent",
  desk: "/desk",
  demo: "/demo",
  payment: (id: string) => `/payments/${id}`,
  ask: (account: string) => `/ask/${account}`,
} as const;

export const navigation = [
  { key: "home", href: routes.home },
  { key: "desk", href: routes.desk },
  { key: "activity", href: routes.activity },
  { key: "guests", href: routes.guests },
  { key: "agent", href: routes.agent },
  { key: "demo", href: routes.demo },
] as const;

export type NavKey = (typeof navigation)[number]["key"];

/** API paths the browser calls. */
export const api = {
  tryPayment: "/api/try",
  invoices: "/api/invoices",
  payment: (id: string) => `/api/payments/${id}`,
  approval: (id: string) => `/api/approvals/${id}`,
  authNonce: "/api/auth/nonce",
  authVerify: "/api/auth/verify",
  family: "/api/family",
  familySteps: "/api/family/steps",
  familyMembers: "/api/family/members",
  familyAllow: "/api/family/members/allow",
} as const;
