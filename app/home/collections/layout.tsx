/**
 * The collections page is a client component and cannot export metadata, so
 * the title lives in this server layout.
 */
export const metadata = { title: "Collections" }

export default function CollectionsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
