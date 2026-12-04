import _ from "lodash";
import { UserRole } from "../models/db.types";

export function hasCurrentUserRoles(
    currentUserRoleIds: string[],
    allUserRoles: UserRole[],
    roleCodes: string[]
): boolean {
    const userRoleIds = _(allUserRoles)
        .filter(role => roleCodes.includes(role.code))
        .map(role => role.id)
        .value();

    return !_(currentUserRoleIds).intersection(userRoleIds).isEmpty();
}
