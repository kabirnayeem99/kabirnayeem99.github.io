import { hasText } from "../scripts/modules/guards.ts";
import navigationLabelsJson from "../data/site-content/navigation-labels.json";
import { navigationLabelsSchema } from "./content-schema.ts";
import { isLang, LANGS } from "./locale-config";

const navigationLabels = navigationLabelsSchema.parse(navigationLabelsJson);

type BreadcrumbPageId = "work" | "project" | "blog" | "stats" | "reading";

export interface SchemaGraphInput {
  readonly baseUrl: string;
  readonly websiteName: string;
  readonly personName: string;
  readonly canonicalUrl: string;
  readonly ogImageUrl: string;
  readonly socialProfiles: readonly string[];
  readonly lang?: string;
  readonly pageTitle?: string;
  readonly pageDescription?: string;
  readonly breadcrumb?: {
    readonly homeLabel: string;
    readonly pageLabel: string;
  };
  /** The home page in some language: a ProfilePage, about its person. */
  readonly isProfile?: boolean;
}

export function buildBreadcrumb(
  pageId: BreadcrumbPageId,
  lang: string,
): { readonly homeLabel: string; readonly pageLabel: string } {
  const known = isLang(lang) ? lang : undefined;
  return {
    homeLabel: known === undefined ? "Home" : navigationLabels.index[known],
    pageLabel: known === undefined ? pageId : navigationLabels[pageId][known],
  };
}

const PERSON_FIELDS_BY_LANG: Partial<Record<string, { jobTitle: string; description: string }>> = {
  bn: {
    jobTitle: "সফটওয়্যার ইঞ্জিনিয়ার",
    description: "সফটওয়্যার ইঞ্জিনিয়ার · মুসলিম · বইপ্রেমী · জ্ঞানপিপাসু",
  },
  ar: {
    jobTitle: "مهندس برمجيات",
    description: "مهندس برمجيات · مسلم · محب للقراءة · فضولي",
  },
  ur: {
    jobTitle: "سافٹ ویئر انجینئر",
    description: "سافٹ ویئر انجینئر · مسلمان · کتاب دوست · جستجو کرنے والا",
  },
};

function scriptSafeJson(value: object): string {
  return JSON.stringify(value).replace("</script", "<\\/script");
}

function normalizeSameAsProfiles(profiles: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const profile of profiles) {
    const candidate = profile.trim();
    if (candidate.length === 0) {
      continue;
    }

    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      continue;
    }

    const normalized = parsed.toString();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      output.push(normalized);
    }
  }

  return output;
}

export function buildSchemaGraphJson(input: SchemaGraphInput): string {
  const sameAsProfiles = normalizeSameAsProfiles(input.socialProfiles);
  const localized = hasText(input.lang) ? PERSON_FIELDS_BY_LANG[input.lang] : undefined;
  const personFields = localized ?? {
    jobTitle: "Software Engineer",
    description: "Muslim · Reader · Software Engineer",
  };

  const webPageNode: Record<string, unknown> = {
    "@type": input.isProfile === true ? "ProfilePage" : "WebPage",
    "@id": `${input.canonicalUrl}#webpage`,
    url: input.canonicalUrl,
    inLanguage: hasText(input.lang) ? input.lang : "en",
    isPartOf: { "@id": `${input.baseUrl}/#website` },
    about: { "@id": `${input.baseUrl}/#person` },
  };
  if (input.isProfile === true) webPageNode["mainEntity"] = { "@id": `${input.baseUrl}/#person` };
  if (input.pageTitle !== undefined) webPageNode["name"] = input.pageTitle;
  if (input.pageDescription !== undefined) webPageNode["description"] = input.pageDescription;
  if (input.breadcrumb !== undefined) {
    webPageNode["breadcrumb"] = { "@id": `${input.canonicalUrl}#breadcrumb` };
  }

  const graphNodes: object[] = [
    {
      "@type": "WebSite",
      "@id": `${input.baseUrl}/#website`,
      url: `${input.baseUrl}/`,
      name: input.websiteName,
      publisher: { "@id": `${input.baseUrl}/#person` },
      inLanguage: [...LANGS],
    },
    {
      "@type": "Person",
      "@id": `${input.baseUrl}/#person`,
      name: input.personName,
      url: `${input.baseUrl}/`,
      image: input.ogImageUrl,
      sameAs: sameAsProfiles,
      jobTitle: personFields.jobTitle,
      description: personFields.description,
      worksFor: {
        "@type": "Organization",
        name: "Syarah",
        url: "https://syarah.com/",
      },
      knowsAbout: [
        "Books",
        "Philosophy",
        "Islamic Theology",
        "Urdu",
        "Full-Stack Development",
        "Backend Development",
        "Web Development",
        "Android Development",
        "Kotlin",
        "Kotlin Multiplatform",
        "Flutter",
        "iOS Development",
        "PHP",
        "Laravel",
        "Software Engineering",
      ],
    },
    webPageNode,
  ];

  if (input.breadcrumb !== undefined) {
    graphNodes.push({
      "@type": "BreadcrumbList",
      "@id": `${input.canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: input.breadcrumb.homeLabel,
          item: `${input.baseUrl}/`,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: input.breadcrumb.pageLabel,
          item: input.canonicalUrl,
        },
      ],
    });
  }

  const graph = {
    "@context": "https://schema.org",
    "@graph": graphNodes,
  };

  return scriptSafeJson(graph);
}
