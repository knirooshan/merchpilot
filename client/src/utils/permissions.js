export const isAdmin = (user) => user?.role === "admin";

export const isManagerOrAdmin = (user) =>
  user?.role === "admin" || user?.role === "manager";

export const canDelete = (user) => isAdmin(user);

export const canManageCatalog = (user) => isManagerOrAdmin(user);

export const canViewReports = (user) => isManagerOrAdmin(user);

export const canPerformFinancialActions = (user) => isManagerOrAdmin(user);
