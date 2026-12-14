import "react";

declare module "react" {
  // WebMCP HTML attributes proposed for Chrome AI agent form/tool discovery.
  interface HTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    toolparamdescription?: string;
  }
}
