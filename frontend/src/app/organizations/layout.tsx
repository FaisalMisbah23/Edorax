export default async function OrganizationDashboardLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh w-full bg-muted/20">
    <main className="min-w-0 w-full flex-1">{children}</main>
  </div>;
}
