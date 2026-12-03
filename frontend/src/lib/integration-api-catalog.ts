import {
  INTEGRATION_ACCESS_KEY_HEADER,
  INTEGRATION_SECRET_KEY_HEADER,
} from "@/shared/api/integrations";

export { INTEGRATION_ACCESS_KEY_HEADER, INTEGRATION_SECRET_KEY_HEADER };

export type IntegrationEndpoint = {
  method: "GET" | "POST";
  path: string;
  description: string;
};

export const INTEGRATION_API_CATALOG = {
  name: "Edorax Organization API",
  version: "v1",
  basePath: "/integrations/v1",
  auth: {
    headers: [INTEGRATION_ACCESS_KEY_HEADER, INTEGRATION_SECRET_KEY_HEADER] as const,
  },
  endpoints: [
    { method: "GET", path: "/integrations/v1/connection", description: "Verify API credentials" },
    { method: "GET", path: "/integrations/v1/courses", description: "List allocated published courses" },
    {
      method: "GET",
      path: "/integrations/v1/courses/:course_id/outline",
      description: "Modules and chapters of an allocated course, with stable keys and how chapters lock",
    },
    { method: "GET", path: "/integrations/v1/allocations", description: "List course allocations for your org" },
    { method: "GET", path: "/integrations/v1/coupons", description: "List coupon pools and remaining seats" },
    {
      method: "GET",
      path: "/integrations/v1/enrollments",
      description: "Lookup enrollment by course_id + learner_email or external_assignment_id",
    },
    {
      method: "POST",
      path: "/integrations/v1/enrollments",
      description: "Create org-scoped enrollment (Pathment-style; consumes a coupon seat when available)",
    },
    {
      method: "POST",
      path: "/integrations/v1/enrollments/cancel",
      description: "Cancel org enrollment (org_slug, email, course_id, optional user_id / mentor_id)",
    },
    { method: "GET", path: "/integrations/v1/progress", description: "Read a learner report with module and chapter progress, completion, scores, and study time" },
    {
      method: "GET",
      path: "/integrations/v1/course-requests",
      description: "List course access requests for your org",
    },
    {
      method: "POST",
      path: "/integrations/v1/course-requests",
      description: "Request access to a published course (admin approval required)",
    },
  ] satisfies IntegrationEndpoint[],
} as const;
