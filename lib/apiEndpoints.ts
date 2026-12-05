'use server'
import {
  API_CENTER_DOMAIN,
  API_ENDPOINTS,
  CenterResponse,
  CenterListResponse,
  GlobalCategory,
  CenterDetailData,
} from "./apiEndpoints";

function isGlobalCategory(item: unknown): item is GlobalCategory {
  return (
    item != null &&
    typeof item === "object" &&
    "id" in item &&
    "name" in item &&
    "slug" in item &&
    typeof (item as GlobalCategory).name === "string" &&
    typeof (item as GlobalCategory).slug === "string"
  );
}

function extractGlobalCategories(json: unknown): GlobalCategory[] {
  if (!json || typeof json !== "object") return [];
  const root = json as Record<string, unknown>;
  const first = root.data;
  if (Array.isArray(first)) return first.filter(isGlobalCategory);
  if (first && typeof first === "object" && "data" in first && Array.isArray((first as { data: unknown }).data)) {
    return (first as { data: unknown[] }).data.filter(isGlobalCategory);
  }
  return [];
}

export async function fetchGlobalCategoriesClient(): Promise<GlobalCategory[]> {
  try {
    const res = await fetch(API_ENDPOINTS.GLOBAL_CATEGORIES, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        domain: API_CENTER_DOMAIN,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      console.warn("[global-categories] HTTP", res.status);
      return [];
    }
    const json: unknown = await res.json();
    const list = extractGlobalCategories(json);
    if (list.length) return list;
    const fallback = json as { data?: unknown };
    if (Array.isArray(fallback.data)) return fallback.data.filter(isGlobalCategory);
    return [];
  } catch (e) {
    console.error("[global-categories]", e);
    return [];
  }
}

export type CentersSearchParams = {
  search?: string;
  global_category_id?: string;
  global_category_slug?: string;
  rate?: string;
  page?: number;
  per_page?: number;
};

export interface CentersSearchResponse {
  centers: CenterDetailData[];
  total: number;
  lastPage: number;
  currentPage: number;
  perPage: number;
}

export async function fetchCentersSearchClient(
  params: CentersSearchParams,
  options: { includeWorkers?: boolean } = {}
): Promise<CentersSearchResponse> {
  try {
    const qs = new URLSearchParams();
    
    const includeList = [
      "global_categories",
      "branches",
      "categories",
      "services",
      "packages",
      "about_us",
      "vacations"
    ];
    if (options.includeWorkers) {
      includeList.push("workers");
    }
    qs.set("include", includeList.join(","));

    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.global_category_id) qs.set("global_category_id", params.global_category_id);
    if (params.global_category_slug) qs.set("global_category_slug", params.global_category_slug);
    if (params.rate) qs.set("rate", params.rate);
    
    qs.set("page", (params.page ?? 1).toString());
    qs.set("per_page", (params.per_page ?? 15).toString());

    const url = `${API_ENDPOINTS.CENTERS}?${qs}`;

    // ✅ FIX: Add a 15-second timeout so the UI doesn't spin forever if the backend hangs
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        domain: API_CENTER_DOMAIN,
      },
      cache: "no-store",
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);

    if (!res.ok) {
      console.error("[centers-search] HTTP", res.status, res.statusText);
      throw new Error(`Failed to fetch centers: ${res.status}`);
    }

    const json: CenterResponse | CenterListResponse = await res.json();
    
    const isPaginated = !Array.isArray(json.data) && json.data && "current_page" in json.data;
    
    let centers: CenterDetailData[] = [];
    let total = 0;
    let lastPage = 1;
    let currentPage = 1;
    let perPage = 15;

    if (isPaginated) {
      const paginatedData = json.data as any;
      centers = Array.isArray(paginatedData.data) ? paginatedData.data : [];
      total = paginatedData.total ?? 0;
      lastPage = paginatedData.last_page ?? 1;
      currentPage = paginatedData.current_page ?? 1;
      perPage = paginatedData.per_page ?? 15;
    } else {
      centers = Array.isArray(json.data) ? json.data : (json.data as any).data || [];
      total = centers.length;
    }
    
    if (!Array.isArray(centers)) {
      console.error("[centers-search] Unexpected response shape", json);
      return { centers: [], total: 0, lastPage: 1, currentPage: 1, perPage: 15 };
    }

    return {
      centers,
      total,
      lastPage,
      currentPage,
      perPage
    };

  } catch (error: any) {
    if (error.name === 'AbortError') {
        console.error("[centers-search] Request timed out after 15 seconds.");
    } else {
        console.error("[centers-search]", error);
    }
    throw error; 
  }
}