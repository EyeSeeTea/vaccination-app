import _ from "lodash";
import "../utils/lodash-mixins";
import DbD2, { metadataFields } from "./db-d2";
import {
    Category,
    DataElementGroup,
    CategoryCombo,
    CategoryOptionGroup,
    DataElement,
    OrganisationUnitLevel,
    Ref,
    CategoryOption,
    CategoryOptionCombo,
    Attribute,
    Indicator,
    getId,
    getCode,
    NamedRef,
    UserRole,
} from "./db.types";
import { sortAgeGroups } from "../utils/age-groups";
import { interpolate } from "../utils/strings";
import { assert } from "../utils/assert";
import { dataElementsInfo, indicatorsInfo } from "./D2CampaignMetadata";

/*
    User roles are matched by code (not by name), so they can be renamed freely.
    The codes are set in the server via API (the Users app does not show them).
*/
export const userRoleCodes = {
    appAccess: "RVC_APP_ACCESS", // VC App: Access
    campaignManager: "RVC_APP_CAMPAIGN_MANAGER", // VC App: Campaign Manager
    feedback: "RVC_APP_FEEDBACK", // VC App: Feedback
    setTargetPopulation: "RVC_SET_TARGET_POPULATION", // VC: Set Target Population
    positionPmrMfpMtl: "POSITION_PMR_MFP_MTL", // Position: PMR/MFP/MTL
    positionData: "POSITION_DATA", // Position: Data
    positionStandardUser: "POSITION_STANDARD_USER", // Position: Standard User
    dataEntryAccessAndEdit: "DATA_ENTRY_ACCESS_AND_EDIT", // Data Entry: Access and Edit
    positionMedCo: "POSITION_MEDCO", // Position: MedCo
    positionTesaCo: "POSITION_TESACO", // Position: TesaCo
};

/* Roles of users in campaign projects: they can set the target population and get dashboard access */
export const projectUserRoleCodes = [
    userRoleCodes.positionPmrMfpMtl,
    userRoleCodes.positionData,
    userRoleCodes.positionStandardUser,
    userRoleCodes.dataEntryAccessAndEdit,
];

const categoryCodes = [
    "RVC_GENDER",
    "RVC_TYPE",
    "RVC_WS",
    "RVC_ANTIGEN",
    "RVC_DOSE",
    "RVC_SEVERITY",
    "RVC_AGE_GROUP",
    "RVC_DISTATUS",
];

export const baseConfig = {
    expirationDays: 8,
    categoryCodeForAntigens: "RVC_ANTIGEN",
    categoryCodeForAgeGroup: "RVC_AGE_GROUP",
    categoryCodeForCampaignType: "RVC_TYPE",
    categoryCodeForDoses: "RVC_DOSE",
    categoryComboCodeForAgeGroup: "RVC_AGE_GROUP",
    categoryComboCodeForAntigenAgeGroup: "RVC_ANTIGEN_AGE_GROUP",
    categoryComboCodeForAntigenDosesAgeGroup: "RVC_ANTIGEN_DOSE_AGE_GROUP",
    categoryComboCodeForAntigenDosesAgeGroupType: "RVC_ANTIGEN_DOSE_TYPE_AGE_GROUP",
    dataElementGroupCodeForAntigens: "RVC_ANTIGEN",
    dataElementGroupCodeForPopulation: "RVC_POPULATION",
    dataElementDosesAdministeredCode: "RVC_DOSES_ADMINISTERED",
    categoryComboCodeForTeams: "RVC_TEAM",
    categoryCodeForTeams: "RVC_TEAM",
    categoryOptionCodeReactive: "RVC_REACTIVE",
    categoryOptionCodePreventive: "RVC_PREVENTIVE",
    categoryOptionGroupOfAntigensWithSelectableType: "RVC_ANTIGEN_TYPE_SELECTABLE",
    categoryOptionGroupForAgeGroupsInDose: `{antigenCode}_DOSE_{doseIndex}_AGE_GROUP`,
    categoryOptionGroupForAgeGroupsInDoseOptional: `{antigenCode}_DOSE_{doseIndex}_AGE_GROUP_OPTIONAL`,
    legendSetsCode: "RVC_LEGEND_ZERO",
    attributeCodeForApp: "RVC_CREATED_BY_VACCINATION_APP",
    attributeNameForHideInTallySheet: "hideInTallySheet",
    attributeCodeForDataInputPeriods: "RVC_DATA_INPUT_PERIODS",
    dataElementCodeForTotalPopulation: "RVC_TOTAL_POPULATION",
    dataElementCodeForAgeDistribution: "RVC_AGE_DISTRIBUTION",
    dataElementCodeForPopulationByAge: "RVC_POPULATION_BY_AGE",
    dataSetDashboardCodePrefix: "RVC_CAMPAIGN",
    dataSetExtraIdentifiables: ["AdRfEJo79yD", "SrPi5dzhNcD"],
    userRoleCodes: {
        manager: [userRoleCodes.campaignManager],
        feedback: [userRoleCodes.feedback],
        targetPopulation: [userRoleCodes.setTargetPopulation, ...projectUserRoleCodes],
    },
};

export const baseCategoriesForDosesAdministered = [
    baseConfig.categoryCodeForAntigens,
    baseConfig.categoryCodeForDoses,
    baseConfig.categoryCodeForCampaignType,
    baseConfig.categoryCodeForAgeGroup,
];

type BaseConfig = typeof baseConfig;

export interface MetadataConfig extends BaseConfig {
    currentUser: User;
    userRoles: UserRole[];
    attributes: {
        app: Attribute;
        hideInTallySheet: Attribute;
        dataInputPeriods: Attribute;
    };
    organisationUnitLevels: OrganisationUnitLevel[];
    categories: Category[];
    categoriesDisaggregation: Array<{
        name: string;
        code: string;
        dataDimensionType: "DISAGGREGATION" | "ATTRIBUTE";
        dataDimension: boolean;
        $categoryOptions:
            | { kind: "fromAntigens" }
            | { kind: "fromAgeGroups" }
            | { kind: "fromDoses" }
            | { kind: "values"; values: CategoryOption[] };
    }>;
    defaults: {
        categoryOptionCombo: CategoryOptionCombo;
    };
    categoryOptions: CategoryOptionWithTranslations[];
    categoryCombos: CategoryCombo[];
    population: {
        dataElementGroup: DataElementGroup;
        totalPopulationDataElement: DataElement;
        ageDistributionDataElement: DataElement;
        ageGroupCategory: Category;
    };
    dataElements: DataElement[];
    dataElementsDisaggregation: Array<DataElementDisaggregation>;
    indicators: Indicator[];
    antigens: Array<AntigenConfig>;
    legendSets: Array<{
        id: string;
    }>;
    dataSets: {
        extraActivities: DataSet[];
    };
}

type CategoryOptionWithTranslations = CategoryOption & {
    translations: Record<Locale, string>;
};

type Locale = string;

export type CategoryInfo = {
    code: string;
    optional: boolean;
};

export type DataElementDisaggregation = {
    name: string;
    code: string;
    id: string;
    categories: Record<AntigenCode, Array<CategoryInfo>>;
};

export type AntigenConfig = {
    id: string;
    name: string;
    displayName: string;
    code: string;
    dataElements: { id: string; code: string; optional: boolean; order: number }[];
    categoriesOverride: Record<Code, { options: NamedRef[] }>;
    ageGroups: AgeGroups;
    doses: Dose[];
    isTypeSelectable: boolean;
};

type AgeGroups = Array<CategoryOption[][]>;

type AgeGroupsOptionable = { options: Array<CategoryOption[][]>; optional: boolean };

export type Dose = {
    id: string;
    code: string;
    name: string;
    displayName: string;
    // Some antigens (i.e Malaria) have different age groups for specific doses
    ageGroups: AgeGroupsOptionable;
};

type Code = string;

export type DataSet = { id: string; name: string; code: string };

export type User = {
    id: string;
    name: string;
    orgUnitIds: string[];
    userRoleIds: string[];
};

function getCategoriesDisaggregation(
    categories: Category[]
): MetadataConfig["categoriesDisaggregation"] {
    return categories.map(category => {
        let $categoryOptions: MetadataConfig["categoriesDisaggregation"][0]["$categoryOptions"];

        if (category.code === baseConfig.categoryCodeForAntigens) {
            $categoryOptions = { kind: "fromAntigens" };
        } else if (category.code === baseConfig.categoryCodeForAgeGroup) {
            $categoryOptions = { kind: "fromAgeGroups" };
        } else if (category.code === baseConfig.categoryCodeForDoses) {
            $categoryOptions = { kind: "fromDoses" };
        } else {
            $categoryOptions = {
                kind: "values",
                values: category.categoryOptions,
            };
        }

        return {
            id: category.id,
            name: category.displayName,
            code: category.code,
            dataDimensionType: category.dataDimensionType,
            dataDimension: category.dataDimension,
            $categoryOptions,
        };
    });
}

export function getRvcCode(parts: Array<string | undefined>): string {
    const code = _(parts)
        .compact()
        .map(part => part.replace(/\s*/g, "").replace(/^RVC_/, "").toUpperCase())
        .join("_");
    return "RVC_" + code;
}

export function getDashboardCode(config: MetadataConfig, dataSetId: string): string {
    return config.dataSetDashboardCodePrefix + "_" + dataSetId;
}

export function getByIndex<T, K extends keyof T>(objects: T[], key: K, value: T[K]): T {
    return _(objects)
        .keyBy(key)
        .getOrFail(value as any) as T;
}

function getFromRefs<T>(refs: Ref[], objects: T[]): T[] {
    const objectsById = _.keyBy(objects, "id");
    return refs.map(ref => _(objectsById).getOrFail(ref.id));
}

const dataElementsFromInfo = () =>
    dataElementsInfo.map(
        (deInfo): DataElement => ({
            id: deInfo.modelCode,
            code: deInfo.modelCode,
            displayName: deInfo.name,
            categoryCombo: { id: "VIRTUAL" },
            formName: deInfo.name,
        })
    );

const indicatorsFromInfo = () =>
    indicatorsInfo.map(
        (indicatorInfo): Indicator => ({
            id: indicatorInfo.modelCode,
            code: indicatorInfo.modelCode,
        })
    );

function getConfigDataElementsDisaggregation(
    antigens: MetadataConfig["antigens"],
    dataElementGroups: DataElementGroup[],
    dataElements: DataElement[],
    categoryCombos: CategoryCombo[],
    categories: Category[]
): MetadataConfig["dataElementsDisaggregation"] {
    const groupsByCode = _.keyBy(dataElementGroups, getCode);
    const catCombosByCode = _.keyBy(categoryCombos, getCode);

    const dataElementsFromGroup = getFromRefs(
        _(groupsByCode).getOrFail(baseConfig.dataElementGroupCodeForAntigens).dataElements,
        dataElements
    );

    const dataElementsForAntigens = _(dataElementsFromGroup)
        .concat(dataElementsFromInfo())
        .uniqBy(de => de.code)
        .value();

    return dataElementsForAntigens.map(
        (dataElement): MetadataConfig["dataElementsDisaggregation"][0] => {
            const getCategories = (
                typeString: string,
                options: { antigen?: AntigenConfig } = {}
            ): Category[] | undefined => {
                const { antigen } = options;
                const code = getRvcCode([
                    "RVC_DE",
                    dataElement.code,
                    antigen ? antigen.code.replace(/ANTIGEN_/, "") : undefined,
                    typeString,
                ]);
                const categoryCombo = catCombosByCode[code];
                if (!categoryCombo) return undefined;

                const categoryRefs = categoryCombo ? categoryCombo.categories : [];
                const objectsById = _.keyBy(categories, getId);
                return categoryRefs.map(ref => _(objectsById).getOrFail(ref.id));
            };

            const requiredCategoriesDefault = getCategories("REQUIRED");
            const optionalCategoriesDefault = getCategories("OPTIONAL");
            const categoriesByCode = _.keyBy(categories, getCode);

            // Categories can be customized by antigen
            const categoriesByAntigen = _(antigens)
                .map(antigen => {
                    const requiredCategories = _(
                        getCategories("REQUIRED", { antigen }) || requiredCategoriesDefault
                    )
                        .map(category => ({ code: category.code, optional: false }))
                        .value();

                    const optionalCategories = _(
                        getCategories("OPTIONAL", { antigen }) || optionalCategoriesDefault
                    )
                        .map(category => ({ code: category.code, optional: true }))
                        .value();

                    // Special case for 'Doses administered': to reduce the number of categories in
                    // the category combo (which generates COCs), add inconditionally categories
                    // that are always present for this data element.
                    const baseCategories =
                        dataElement.code === baseConfig.dataElementDosesAdministeredCode
                            ? _(categoriesByCode)
                                  .at(baseCategoriesForDosesAdministered)
                                  .map(category => ({ code: category.code, optional: false }))
                                  .value()
                            : [];

                    const categories = _(baseCategories)
                        .concat(requiredCategories)
                        .concat(optionalCategories)
                        .uniqBy(getCode)
                        .value();

                    return [antigen.code, categories] as [typeof antigen.code, typeof categories];
                })
                .fromPairs()
                .value();

            return {
                id: dataElement.id,
                name: dataElement.displayName,
                code: dataElement.code,
                categories: categoriesByAntigen,
            };
        }
    );
}

const dataElementsOrderByCode = [
    "RVC_DOSES_ADMINISTERED", //
    "RVC_DOSES_USED",
    "RVC_ADS_USED",
    "RVC_NEEDLES",
    "RVC_SYRINGES",
    "RVC_SAFETY_BOXES",
    "RVC_AEB",
    "RVC_AEFI",
];

function getAntigens(
    dataElementGroups: DataElementGroup[],
    dataElements: DataElement[],
    categories: Category[],
    categoryOptionGroups: CategoryOptionGroup[]
): MetadataConfig["antigens"] {
    const categoriesByCode = _.keyBy(categories, "code");
    const categoryOptions = _(categoriesByCode).getOrFail(
        baseConfig.categoryCodeForAntigens
    ).categoryOptions;
    const dataElementGroupsByCode = _.keyBy(dataElementGroups, "code");
    const categoryOptionGroupsByCode = _.keyBy(categoryOptionGroups, "code");

    const antigenIdsSelectable = new Set(
        _(categoryOptionGroupsByCode)
            .getOrFail(baseConfig.categoryOptionGroupOfAntigensWithSelectableType)
            .categoryOptions.map(co => co.id)
    );

    const antigensMetadata = categoryOptions.map(
        (categoryOption): MetadataConfig["antigens"][0] => {
            const getDataElements = (typeString: string) => {
                const code = getRvcCode([categoryOption.code, typeString]);
                const dataElementsForType0 = getFromRefs(
                    _(dataElementGroupsByCode).getOrFail(code).dataElements,
                    dataElements
                );

                const dataElementsForType = _(dataElementsForType0)
                    .map(dataElement => {
                        // Disaggregated dataElements use "-" as separator (ie. "RVC_DA-BCG-1-PREVENTIVE")
                        const isDisaggregated = dataElement.code.includes("-");
                        if (!isDisaggregated) return dataElement;

                        const codePrefix = assert(dataElement.code.split("-")[0]);
                        const deInfo = dataElementsInfo.find(de => de.code.startsWith(codePrefix));
                        // For disaggregated data elements, use modelCode as domain ID (as
                        // we don't have actual objects in the database)
                        return deInfo
                            ? { id: deInfo.modelCode, code: deInfo.modelCode }
                            : { id: dataElement.id, code: dataElement.code };
                    })
                    .uniqBy(de => de.code)
                    .value();

                return dataElementsForType.map(de => ({
                    id: de.id,
                    code: de.code,
                    optional: typeString === "OPTIONAL",
                    order: dataElementsOrderByCode.indexOf(de.code) ?? Number.MAX_VALUE,
                }));
            };

            const dataElementsForAntigens = _.concat(
                getDataElements("REQUIRED"),
                getDataElements("OPTIONAL")
            );

            const dataElementSorted = _.orderBy(dataElementsForAntigens, de => de.order);

            const mainAgeGroups = _(categoryOptionGroupsByCode).getOrFail(
                getRvcCode([categoryOption.code, "AGE_GROUP"])
            ).categoryOptions;

            const { categoryComboCodeForAgeGroup } = baseConfig;
            const sortConfig = { categoryComboCodeForAgeGroup, categories };

            const ageGroups = sortAgeGroups(sortConfig, mainAgeGroups).map(mainAgeGroup => {
                const codePrefix = getRvcCode([
                    categoryOption.code,
                    "AGE_GROUP",
                    mainAgeGroup.name,
                ]);
                const disaggregatedAgeGroups = _(categoryOptionGroups)
                    .filter(cog => cog.code.startsWith(codePrefix))
                    .sortBy(cog => cog.code)
                    .map(cog => sortAgeGroups(sortConfig, cog.categoryOptions))
                    .value();
                return [[mainAgeGroup], ...disaggregatedAgeGroups];
            });

            const dosesIds = _(categoryOptionGroupsByCode)
                .getOrFail(getRvcCode([categoryOption.code, "DOSES"]))
                .categoryOptions.map(co => co.id);

            const allDoses = _(categoriesByCode).getOrFail(
                baseConfig.categoryCodeForDoses
            ).categoryOptions;

            const doses = _(allDoses)
                .filter(doseOption => dosesIds.includes(doseOption.id))
                .map((doseOption): Dose => {
                    const ageGroupsForDose = getAgeGroupsForDose(
                        doseOption,
                        categoryOption,
                        categoryOptionGroupsByCode,
                        ageGroups
                    );

                    return {
                        id: doseOption.id,
                        code: doseOption.code,
                        name: doseOption.displayName,
                        displayName: doseOption.displayName,
                        ageGroups: ageGroupsForDose,
                    };
                })
                .value();

            const allAgeGroupsFromDoses = doses.flatMap(dose => dose.ageGroups.options);

            return {
                id: categoryOption.id,
                name: categoryOption.name,
                displayName: categoryOption.displayName,
                code: categoryOption.code,
                dataElements: dataElementSorted,
                categoriesOverride: getCategoriesOverride(categoryOption, categoryOptionGroups),
                ageGroups: allAgeGroupsFromDoses,
                doses: doses,
                isTypeSelectable: antigenIdsSelectable.has(categoryOption.id),
            };
        }
    );

    return antigensMetadata;
}

function buildAgeGroupsOptionable(
    ageGroups: AgeGroups,
    options?: { optional: boolean }
): AgeGroupsOptionable {
    return { options: ageGroups, optional: options?.optional ?? false };
}

function getAgeGroupsForDose(
    doseCategoryOption: CategoryOption,
    antigenCategoryOption: CategoryOption,
    categoryOptionGroupsByCode: _.Dictionary<CategoryOptionGroup>,
    antigenAgeGroups: AgeGroups
): AgeGroupsOptionable {
    const doseIndex = doseCategoryOption.name.match(/(\d+)/)?.[1];

    if (doseIndex === undefined) {
        console.error(`Dose index not found for ${doseCategoryOption.name}`);
        return buildAgeGroupsOptionable(antigenAgeGroups);
    } else {
        const namespace = { antigenCode: antigenCategoryOption.code, doseIndex: doseIndex };
        const optionalKey = interpolate(
            baseConfig.categoryOptionGroupForAgeGroupsInDoseOptional,
            namespace
        );
        const key = interpolate(baseConfig.categoryOptionGroupForAgeGroupsInDose, namespace);

        const optionsGroupRequired = categoryOptionGroupsByCode[key];
        const optionalOptionsGroup = categoryOptionGroupsByCode[optionalKey];

        const { isOptional, optionsGroup } = optionsGroupRequired
            ? { isOptional: false, optionsGroup: optionsGroupRequired }
            : optionalOptionsGroup
            ? { isOptional: true, optionsGroup: optionalOptionsGroup }
            : { isOptional: undefined, optionsGroup: undefined };

        if (optionsGroup) {
            // Filter the base age groups nested structure and keep only those present for the specific dose
            const ageGroupsForDose = optionsGroup.categoryOptions;
            return buildAgeGroupsOptionable(filterAgeGroups(antigenAgeGroups, ageGroupsForDose), {
                optional: isOptional,
            });
        } else {
            return buildAgeGroupsOptionable(antigenAgeGroups);
        }
    }
}

function filterAgeGroups(antigenAgeGroups: AgeGroups, ageGroupsToKeep: Ref[]): AgeGroups {
    return antigenAgeGroups
        .map(ageGroupsList =>
            ageGroupsList
                .map(ageGroups =>
                    ageGroups.filter(ageGroup =>
                        ageGroupsToKeep.some(ageGroupForDose => ageGroupForDose.id === ageGroup.id)
                    )
                )
                .filter(xs => xs.length > 0)
        )
        .filter(xs => xs.length > 0);
}

function getCategoriesOverride(
    antigen: CategoryOption,
    categoryOptionGroups: CategoryOptionGroup[]
): MetadataConfig["antigens"][0]["categoriesOverride"] {
    const overridesPrefix = getRvcCode([antigen.code, "CATEGORY_OVERRIDE"]);

    return _(categoryOptionGroups)
        .filter(cog => cog.code.startsWith(overridesPrefix))
        .map(cog => {
            const categoryCode = cog.code.match(/CATEGORY_OVERRIDE_(.*)$/)?.[1];
            if (!categoryCode) return;

            return [categoryCode, { options: cog.categoryOptions }] as [
                Code,
                { options: typeof cog.categoryOptions }
            ];
        })
        .compact()
        .fromPairs()
        .value();
}

function getPopulationMetadata(
    dataElements: DataElement[],
    dataElementGroups: DataElementGroup[],
    categories: Category[]
): MetadataConfig["population"] {
    const dataElementsByCode = _(dataElements).keyBy(de => de.code);

    const totalPopulationDataElement = dataElementsByCode.getOrFail(
        baseConfig.dataElementCodeForTotalPopulation
    );
    const ageDistributionDataElement = dataElementsByCode.getOrFail(
        baseConfig.dataElementCodeForAgeDistribution
    );

    const ageGroupCategory = _(categories)
        .keyBy("code")
        .getOrFail(baseConfig.categoryCodeForAgeGroup);

    const populationGroup = _(dataElementGroups)
        .keyBy("code")
        .getOrFail(baseConfig.dataElementGroupCodeForPopulation);

    return {
        totalPopulationDataElement: totalPopulationDataElement,
        ageDistributionDataElement: ageDistributionDataElement,
        ageGroupCategory,
        dataElementGroup: populationGroup,
    };
}

function getAttributes(attributes: Attribute[]) {
    const attributesByCode = _(attributes).keyBy(attribute => attribute.code);
    const attributesByName = _(attributes).keyBy(attribute => attribute.name);

    return {
        app: attributesByCode.getOrFail(baseConfig.attributeCodeForApp),
        hideInTallySheet: attributesByName.getOrFail(baseConfig.attributeNameForHideInTallySheet),
        dataInputPeriods: attributesByCode.getOrFail(baseConfig.attributeCodeForDataInputPeriods),
    };
}

function getDefaults(metadata: RawMetadataConfig1): MetadataConfig["defaults"] {
    return {
        categoryOptionCombo: _(metadata.categoryOptionCombos)
            .keyBy(coc => coc.displayName)
            .getOrFail("default"),
    };
}

type CategoryOptionWithD2Translations = CategoryOption & {
    translations: Array<{ property: string; locale: string; value: string }>;
};

type RawMetadataConfig1 = {
    attributes: Attribute[];
    categories: Array<
        Omit<Category, "categoryOptions"> & {
            categoryOptions: CategoryOptionWithD2Translations[];
        }
    >;
    categoryCombos: CategoryCombo[];
    categoryOptionCombos: CategoryOptionCombo[];
    categoryOptionGroups: CategoryOptionGroup[];
    dataElementGroups: DataElementGroup[];
    dataElements: DataElement[];
    dataSets: DataSet[];
    indicators: Indicator[];
    organisationUnitLevels: OrganisationUnitLevel[];
    userRoles: UserRole[];
    legendSets: Ref[];
};

type RawMetadataConfig2 = {
    categories: Omit<Category, "categoryOptions">[];
};

export async function getMetadataConfig(db: DbD2): Promise<MetadataConfig> {
    const userRoleCodes = _(baseConfig.userRoleCodes as _.Dictionary<string[]>)
        .values()
        .flatten()
        .uniq()
        .value();

    const userRoleFields = { id: true, name: true, code: true };
    const userRolesFilter = "code:in:[" + userRoleCodes.join(",") + "]";
    const codeFilter = "code:startsWith:RVC_";
    const modelParams = { filters: [codeFilter] };

    const metadataParams1 = {
        attributes: {},
        categories: {
            fields: {
                ...metadataFields.categories,
                categoryOptions: {
                    ...metadataFields.categoryOptions,
                    translations: { property: true, locale: true, value: true },
                },
            },
            filters: [`code:in:[${categoryCodes.join(",")}]`],
        },
        categoryCombos: modelParams,
        categoryOptionGroups: {
            ...modelParams,
            fields: {
                id: true,
                code: true,
                name: true,
                categoryOptions: { id: true, code: true, name: true, displayName: true },
            },
        },
        categoryOptionCombos: { filters: ["name:eq:default"] },
        dataElementGroups: modelParams,
        dataElements: modelParams,
        indicators: { fields: { id: true, code: true }, filters: [codeFilter] },
        dataSets: {
            fields: { id: true, name: true, code: true },
            filters: [`id:in:[${baseConfig.dataSetExtraIdentifiables.join(",")}]`],
        },
        legendSets: { fields: { id: true, code: true }, filters: [codeFilter] },
        organisationUnitLevels: {},
        userRoles: { fields: userRoleFields, filters: [userRolesFilter] },
    };

    // Second request with different fields to avoid fetching too much data
    const metadataParams2 = {
        categories: {
            fields: _.omit(metadataFields.categories, ["categoryOptions"]),
            filters: ["code:in:[RVC_TEAM]"],
        },
    };

    const metadata1 = await db.getMetadata<RawMetadataConfig1>(metadataParams1);
    const metadata2 = await db.getMetadata<RawMetadataConfig2>(metadataParams2);
    const metadata2b: Pick<RawMetadataConfig1, "categories"> = {
        categories: metadata2.categories.map(category => ({ ...category, categoryOptions: [] })),
    };
    const metadata = mergeMetadata(metadata1, metadata2b);

    const antigens = getAntigens(
        metadata.dataElementGroups,
        metadata.dataElements,
        metadata.categories,
        metadata.categoryOptionGroups
    );
    const metadataConfig: MetadataConfig = {
        ...baseConfig,
        currentUser: await db.getCurrentUser(),
        attributes: getAttributes(metadata.attributes),
        organisationUnitLevels: metadata.organisationUnitLevels,
        categories: metadata.categories,
        categoriesDisaggregation: getCategoriesDisaggregation(metadata.categories),
        categoryOptions: _(metadata.categories)
            .flatMap(category => category.categoryOptions)
            .map(categoryOption => addNameTranslations(categoryOption))
            .value(),
        categoryCombos: metadata.categoryCombos,
        dataElements: _(metadata.dataElements)
            .concat(dataElementsFromInfo())
            .uniqBy(de => de.code)
            .value(),
        indicators: _(metadata.indicators)
            .concat(indicatorsFromInfo())
            .uniqBy(ind => ind.code)
            .value(),
        dataElementsDisaggregation: getConfigDataElementsDisaggregation(
            antigens,
            metadata.dataElementGroups,
            metadata.dataElements,
            metadata.categoryCombos,
            metadata.categories
        ),
        defaults: getDefaults(metadata),
        antigens: antigens,
        population: getPopulationMetadata(
            metadata.dataElements,
            metadata.dataElementGroups,
            metadata.categories
        ),
        userRoles: metadata.userRoles,
        legendSets: metadata.legendSets,
        dataSets: { extraActivities: metadata.dataSets },
    };

    return metadataConfig;
}

type AntigenCode = string;

type GenericMetadata = Record<string, unknown[]>;

// Merges two metadata objects, concatenating arrays (omit special "system" property)
function mergeMetadata<T1 extends GenericMetadata, T2 extends GenericMetadata>(
    metadata1: T1,
    metadata2: T2
): T1 & T2 {
    const clean = <T extends GenericMetadata>(obj: T) => _.omit(obj, ["system"]) as T;

    return _.mergeWith({}, clean(metadata1), clean(metadata2), (objValue, srcValue) => {
        if (
            (Array.isArray(objValue) || objValue === undefined) &&
            (Array.isArray(srcValue) || srcValue === undefined)
        ) {
            return [...(objValue || []), ...(srcValue || [])];
        } else {
            throw new Error("Cannot merge metadata: incompatible types");
        }
    });
}

function addNameTranslations(
    categoryOption: CategoryOptionWithD2Translations
): CategoryOptionWithTranslations {
    const translationsObject = _(categoryOption.translations)
        .filter(translation => translation.property === "NAME")
        .map(translation => [translation.locale, translation.value] as [string, string])
        .fromPairs()
        .value();

    return {
        ...categoryOption,
        translations: translationsObject,
    };
}
