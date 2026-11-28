/** The plain shape every Connections surface renders. No token, no secret. */

export type ConnectionStatus =
  | "connected"
  | "needs_reconnect"
  | "revoked"
  | "error"
  | "not_connected";

export type ManualFieldView = {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  helpUrl: string;
  helpLabel: string;
};

export type ConnectionItem = {
  id: string;
  name: string;
  registryStatus: "available" | "beta" | "coming_soon" | "unavailable";
  connectionStatus: ConnectionStatus;
  accountLabel: string | null;
  authMethods: Array<"oauth" | "manual">;
  manualFields: ManualFieldView[] | null;
  statusMessage: string | null;
  docsUrl: string | null;
};

export function connectionItems(
  views: Array<{
    provider: {
      id: string;
      name: string;
      status: ConnectionItem["registryStatus"];
      statusMessage: string | null;
      docsUrl: string | null;
    };
    connectionStatus: ConnectionStatus;
    accountLabel: string | null;
    authMethods: ConnectionItem["authMethods"];
    manualFields: ConnectionItem["manualFields"];
  }>,
): ConnectionItem[] {
  return views.map((view) => ({
    id: view.provider.id,
    name: view.provider.name,
    registryStatus: view.provider.status,
    connectionStatus: view.connectionStatus,
    accountLabel: view.accountLabel,
    authMethods: view.authMethods,
    manualFields: view.manualFields,
    statusMessage: view.provider.statusMessage,
    docsUrl: view.provider.docsUrl,
  }));
}
