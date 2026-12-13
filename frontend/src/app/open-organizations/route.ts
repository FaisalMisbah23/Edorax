import { redirect } from "next/navigation";
import { setActiveSurfaceCookie } from "@/server/auth/surface";

// Organisation pages live in the learner area, because most organisation teachers are not
// platform instructors. An instructor working on the teaching side reaches them through this
// link, which switches to the learner side first so the learner area does not send them back.
export async function GET() {
  await setActiveSurfaceCookie("learn");
  // Relative redirect: `new URL(path, request.url)` takes its origin from the server's bind
  // address, which is 0.0.0.0 under `next dev -H 0.0.0.0`, standalone or Docker.
  redirect("/organizations");
}
