import Link from "next/link";
import { cn } from "@/lib/utils";

/** Tabs above the admin course list: the courses themselves, and the private learner score reports. */
export function AdminCoursesTabs({ active }: { active: "courses" | "reports" }) {
  const items = [
    { key: "courses" as const, label: "Courses", href: "/admin/courses" },
    { key: "reports" as const, label: "Reports", href: "/admin/course-scores" },
  ];
  return (
    <nav aria-label="Course views" className="flex gap-1 border-b">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={active === item.key ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex h-11 items-center border-b-2 px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:h-10",
            active === item.key
              ? "border-foreground text-foreground"
              : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
