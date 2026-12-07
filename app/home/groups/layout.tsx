/**
 * The groups list page is a client component and cannot export metadata, so
 * the title lives in this server layout. The detail page ([id]) overrides it
 * with its own generateMetadata.
 */
export const metadata = { title: "Chit groups" }

export default function GroupsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
