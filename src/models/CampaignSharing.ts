import _ from "lodash";

import { OrganisationUnitGroupSet, Sharing } from "./db.types";
import Campaign from "./campaign";
import DbD2 from "./db-d2";
import { promiseMap } from "../utils/promises";
import { projectUserRoleCodes, userRoleCodes } from "./config";

/*
    Return sharing object (public, external, user, user groups) accesses for campaign objects.
*/

type Access = {
    id: string;
    access: string;
    displayName?: string;
};

export interface UserAndGroupAccesses {
    users?: Access[];
    userGroups?: Access[];
}

type Permission = "none" | "view" | "edit";

interface ObjectPermission {
    metadata: Permission;
    data?: Permission;
}

interface CurrentUserSharingFilter {
    type: "currentUser";
    permission: ObjectPermission;
}

interface UserGroupsSharingFilter {
    type: "userGroups";
    userGroups: string[];
    permission: ObjectPermission;
}

interface UsersByOrgUnitsSharingFilter {
    type: "usersByOrgUnits";
    level: number;
    /* All groups must match (AND); within a group, any role code (OR) */
    userRoleCodes: Array<string[]>;
    permission: ObjectPermission;
}

interface UsersByOrgUnitsInGroupSetSharingFilter {
    type: "usersByOrgUnitsInGroupSet";
    level: number;
    organisationUnitGroupSetName: string;
    /* All groups must match (AND); within a group, any role code (OR) */
    userRoleCodes: Array<string[]>;
    permission: ObjectPermission;
}

export type SharingFilter =
    | CurrentUserSharingFilter
    | UserGroupsSharingFilter
    | UsersByOrgUnitsSharingFilter
    | UsersByOrgUnitsInGroupSetSharingFilter;

interface User {
    id: string;
    displayName: string;
    userRoles: Array<{
        id: string;
        code: string | undefined;
    }>;
}

const userFields = {
    id: true,
    displayName: true,
    userRoles: { id: true, code: true },
};

interface UserGroup {
    id: string;
    name: string;
    users: User[];
}

const userGroupFields = {
    id: true,
    name: true,
    users: userFields,
};

const accessValues: { [Key in Permission]: string } = {
    none: "--",
    view: "r-",
    edit: "rw",
};

interface SharingDefinition {
    publicPermission: ObjectPermission;
    filters: SharingFilter[];
}

export default class CampaignSharing {
    db: DbD2;

    sharings: { dataSet: SharingDefinition; dashboard: SharingDefinition } = {
        dataSet: {
            publicPermission: { metadata: "edit", data: "edit" },
            filters: [],
        },
        dashboard: {
            publicPermission: { metadata: "none" },
            filters: [
                {
                    type: "currentUser",
                    permission: { metadata: "edit" },
                },
                {
                    type: "userGroups",
                    userGroups: ["Vaccination Referents", "HMIS Officers"],
                    permission: { metadata: "edit" },
                },
                {
                    type: "usersByOrgUnits",
                    level: 4,
                    userRoleCodes: [[userRoleCodes.appAccess], projectUserRoleCodes],
                    permission: { metadata: "edit" },
                },
                {
                    type: "usersByOrgUnits",
                    level: 3,
                    userRoleCodes: [[userRoleCodes.positionMedCo]],
                    permission: { metadata: "edit" },
                },
                {
                    type: "usersByOrgUnitsInGroupSet",
                    level: 3,
                    organisationUnitGroupSetName: "4. Operational Cells",
                    userRoleCodes: [[userRoleCodes.positionTesaCo]],
                    permission: { metadata: "edit" },
                },
            ],
        },
    };

    constructor(private campaign: Campaign) {
        this.db = this.campaign.db;
    }

    public async forDataSet(): Promise<Sharing> {
        return this.getSharing(this.sharings.dataSet);
    }

    public async forDashboard(): Promise<Sharing> {
        return this.getSharing(this.sharings.dashboard);
    }

    private async getSharing(sharingDefinition: SharingDefinition): Promise<Sharing> {
        const userAccessesList = await promiseMap(sharingDefinition.filters, filter => {
            switch (filter.type) {
                case "currentUser":
                    return this.getCurrentUserAccess(filter);
                case "userGroups":
                    return this.getUserGroupAccesses(filter);
                case "usersByOrgUnits":
                    return this.getUsersByOrgUnitsAccesses(filter);
                case "usersByOrgUnitsInGroupSet":
                    return this.getUsersByOrgUnitsInGroupSetAccesses(filter);
            }
        });

        return {
            public: getAccessValue(sharingDefinition.publicPermission),
            external: false,
            users: _.keyBy(getAccesses(userAccessesList, "users"), obj => obj.id),
            userGroups: _.keyBy(getAccesses(userAccessesList, "userGroups"), obj => obj.id),
        };
    }

    private getOrgUnitIdsForLevel(level: number): string[] {
        return _(this.campaign.organisationUnits)
            .map(ou => ou.path.split("/")[level])
            .compact()
            .value();
    }

    private async getCurrentUserAccess(
        filter: CurrentUserSharingFilter
    ): Promise<UserAndGroupAccesses> {
        const { currentUser } = this.campaign.config;

        return {
            users: [
                {
                    id: currentUser.id,
                    access: getAccessValue(filter.permission),
                    displayName: currentUser.name,
                },
            ],
        };
    }

    private async getUserGroupAccesses(
        filter: UserGroupsSharingFilter
    ): Promise<UserAndGroupAccesses> {
        const { userGroups } = await this.db.getMetadata<{ userGroups: UserGroup[] }>({
            userGroups: {
                fields: userGroupFields,
                filters: [`name:in:[${filter.userGroups.join(",")}]`],
            },
        });

        if (userGroups.length !== filter.userGroups.length)
            console.error("Missing user groups for sharing");

        const userGroupAccesses = _(userGroups)
            .map(userGroup => ({
                id: userGroup.id,
                displayName: userGroup.name,
                access: getAccessValue(filter.permission),
            }))
            .value();

        return { userGroups: userGroupAccesses };
    }

    private async getUsersByOrgUnitsAccesses(
        filter: UsersByOrgUnitsSharingFilter
    ): Promise<UserAndGroupAccesses> {
        const orgUnitsIds = this.getOrgUnitIdsForLevel(filter.level);

        const { users: usersWithCampaignOrgUnits } = await this.db.getMetadata<{ users: User[] }>({
            users: {
                fields: userFields,
                filters: [`dataViewOrganisationUnits.id:in:[${orgUnitsIds.join(",")}]`],
            },
        });

        return {
            users: getUserAccessesFilteredByRoles(usersWithCampaignOrgUnits, filter),
        };
    }

    private async getUsersByOrgUnitsInGroupSetAccesses(
        filter: UsersByOrgUnitsInGroupSetSharingFilter
    ): Promise<UserAndGroupAccesses> {
        const orgUnitIds = this.getOrgUnitIdsForLevel(filter.level);

        const { organisationUnitGroupSets } = await this.db.getMetadata<{
            organisationUnitGroupSets: OrganisationUnitGroupSet[];
        }>({
            organisationUnitGroupSets: {
                filters: [`name:eq:${filter.organisationUnitGroupSetName}`],
            },
        });

        const ouGroupSet = _.first(organisationUnitGroupSets);
        const ouGroups = ouGroupSet ? ouGroupSet.organisationUnitGroups : [];

        if (!ouGroupSet)
            console.error(`Missing orgUnitGroupSet: ${filter.organisationUnitGroupSetName}`);

        const orgUnitGroupsMatching = ouGroups.filter(
            ouGroup =>
                !_(ouGroup.organisationUnits)
                    .map(ou => ou.id)
                    .intersection(orgUnitIds)
                    .isEmpty()
        );

        if (_.isEmpty(orgUnitGroupsMatching)) return { users: [] };

        // Get the users directly: DHIS2 ignores the requested fields for users nested in userGroups
        // (it returns only id/code/name/displayName/username, without the userRoles).
        const userGroupNames = orgUnitGroupsMatching.map(oug => oug.name).join(",");

        const { users: usersInGroups } = await this.db.getMetadata<{ users: User[] }>({
            users: {
                fields: userFields,
                filters: [`userGroups.name:in:[${userGroupNames}]`],
            },
        });

        const userAccesses = getUserAccessesFilteredByRoles(usersInGroups, filter);

        return { users: userAccesses };
    }
}

function getAccessValue(objectPermission: ObjectPermission): string {
    return [
        accessValues[objectPermission.metadata],
        accessValues[objectPermission.data || "none"],
        "----",
    ].join("");
}

function getAccesses<K extends keyof UserAndGroupAccesses>(
    userAccessesList: UserAndGroupAccesses[],
    key: K
): Access[] {
    return _(userAccessesList)
        .flatMap(userAccess => userAccess[key] as Access[])
        .compact()
        .uniqBy("id")
        .value();
}

function getUserAccessesFilteredByRoles(
    users: User[],
    sharing: { userRoleCodes: Array<string[]>; permission: ObjectPermission }
): Access[] {
    const userMatchesUserRoles = (user: User) => {
        const userRoles = user.userRoles || [];
        const userRoleCodes = _.compact(userRoles.map(userRole => userRole.code));
        return sharing.userRoleCodes.every(
            expectedCodes => _.intersection(userRoleCodes, expectedCodes).length > 0
        );
    };

    const userAccesses = _(users)
        .filter(userMatchesUserRoles)
        .map(user => ({
            id: user.id,
            displayName: user.displayName,
            access: getAccessValue(sharing.permission),
        }))
        .value();

    return userAccesses;
}
