import type { SessionUser } from "../../types/auth.js";
import { prisma } from "../../db/prisma.js";
import { requireOrganizationAdmin } from "./members.js";

export type OrganizationReportRow = { memberId: string; memberName: string; email: string | null; team: string; courseId: string; course: string; enrollment: string; progressPercent: number; completedAt: string | null; timeSpentSeconds: number };

export async function organizationReport(user: SessionUser, organizationId: string): Promise<OrganizationReportRow[]> {
  await requireOrganizationAdmin(user, organizationId);
  return organizationReportData(organizationId);
}

export async function organizationReportData(organizationId: string): Promise<OrganizationReportRow[]> {
  const classes = await prisma.teachingClass.findMany({ where: { organizationId }, select: {
    id: true, name: true, members: { select: { userId: true, user: { select: { name: true, email: true } } } },
    courses: { select: { course: { select: { id: true, title: true } } } },
  } });
  const pairs = new Map<string, { userId: string; user: { name: string | null; email: string }; courseId: string; course: string; teams: Set<string> }>();
  for (const team of classes) for (const member of team.members) for (const { course } of team.courses) {
    const key = `${member.userId}:${course.id}`;
    const row = pairs.get(key) ?? { userId: member.userId, user: member.user, courseId: course.id, course: course.title, teams: new Set<string>() };
    row.teams.add(team.name); pairs.set(key, row);
  }
  if (!pairs.size) return [];
  const userIds = [...new Set([...pairs.values()].map((row) => row.userId))];
  const courseIds = [...new Set([...pairs.values()].map((row) => row.courseId))];
  const enrollments = await prisma.enrollment.findMany({ where: { userId: { in: userIds }, courseId: { in: courseIds } }, select: {
    id: true, userId: true, courseId: true, lifecycle: true, status: true, percentComplete: true, completedAt: true,
  } });
  const activity = enrollments.length ? await prisma.dailyActivity.groupBy({ by: ["enrollmentId"], where: { enrollmentId: { in: enrollments.map((row) => row.id) } }, _sum: { activeSeconds: true } }) : [];
  const secondsByEnrollment = new Map(activity.map((row) => [row.enrollmentId, row._sum.activeSeconds ?? 0]));
  const enrollmentByKey = new Map(enrollments.map((row) => [`${row.userId}:${row.courseId}`, row]));
  return [...pairs.entries()].map(([key, pair]) => {
    const enrollment = enrollmentByKey.get(key);
    return {
      memberId: pair.userId, memberName: pair.user.name ?? pair.user.email, email: pair.user.email,
      team: [...pair.teams].join(", "), courseId: pair.courseId, course: pair.course,
      enrollment: enrollment?.lifecycle ?? "NOT_ENROLLED", progressPercent: enrollment?.percentComplete ?? 0,
      completedAt: enrollment?.completedAt?.toISOString() ?? null,
      timeSpentSeconds: enrollment ? secondsByEnrollment.get(enrollment.id) ?? 0 : 0,
    };
  }).sort((a, b) => a.memberName.localeCompare(b.memberName) || a.course.localeCompare(b.course));
}

export async function organizationReportCsv(user: SessionUser, organizationId: string) {
  const rows = await organizationReport(user, organizationId);
  const fields: Array<keyof OrganizationReportRow> = ["memberName", "email", "team", "course", "enrollment", "progressPercent", "completedAt", "timeSpentSeconds"];
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [fields.join(","), ...rows.map((row) => fields.map((field) => quote(row[field])).join(","))].join("\r\n");
}
