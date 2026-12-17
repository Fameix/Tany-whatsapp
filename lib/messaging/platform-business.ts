/** Tany's own sender: the number that delivers vendors' sign-in codes and answers their questions about Tany.
 * Its vertical is deliberately not a product, so shop flows, shop logins, workspaces and product lists all
 * exclude it. Only Super Admin manages it (/admin/tany-sender). Free of data-layer imports. */
export const platformBusiness = { id: "tany-platform", name: "Tany", vertical: "platform" } as const;

export const isPlatformBusiness = (business: { id: string; vertical: string }) =>
  business.id === platformBusiness.id && business.vertical === platformBusiness.vertical;
