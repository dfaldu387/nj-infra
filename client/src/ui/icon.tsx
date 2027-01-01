import { BadgeCheck, BellRing, Boxes, Building2, Car, ChartColumn, ClipboardList, Factory, FileSpreadsheet, FolderOpen, Forklift, Globe, Handshake, HardHat, Home, IdCard, IndianRupee, KeyRound, LayoutDashboard, ListChecks, MapPinned, Milestone, ReceiptIndianRupee, Route, Ruler, Settings, ShieldCheck, ShoppingCart, Store, Truck, Users, type LucideProps } from 'lucide-react'

const ICONS = { BadgeCheck, BellRing, Boxes, Building2, Car, ChartColumn, ClipboardList, Factory, FileSpreadsheet, FolderOpen, Forklift, Globe, Handshake, HardHat, Home, IdCard, IndianRupee, KeyRound, LayoutDashboard, ListChecks, MapPinned, Milestone, ReceiptIndianRupee, Route, Ruler, Settings, ShieldCheck, ShoppingCart, Store, Truck, Users }
/** Icon by name, for icons chosen in configuration or the CMS. */
export function Icon({ name, ...p }: { name: string } & LucideProps) {
  const C = ICONS[name as keyof typeof ICONS] ?? Building2
  return <C aria-hidden {...p} />
}
