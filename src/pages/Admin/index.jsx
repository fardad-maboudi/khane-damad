import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CreditCard,
  Images,
  MessageSquareQuote,
  Scissors,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import Seo from "@/components/salon/Seo.jsx";
import { Btn, Container, EmptyState, Spinner } from "@/components/salon/ui.jsx";
import { PageHero } from "@/components/salon/sections.jsx";
import { canManageBookings, getMyMembership } from "@/api/backoffice/team";
import { cn } from "@/lib/utils";
import BookingsTab from "@/components/admin/tabs/BookingsTab.jsx";
import { ResourcesTab, ServicesTab } from "@/components/admin/tabs/CatalogTabs.jsx";
import { SchedulesTab, SlotsTab, TimeoffTab } from "@/components/admin/tabs/ScheduleTabs.jsx";
import { ClientsTab, CreditsTab } from "@/components/admin/tabs/CrmTabs.jsx";
import { EventsTab, SettingsTab } from "@/components/admin/tabs/EventsAndSettingsTabs.jsx";
import { PortfolioTab } from "@/components/admin/tabs/PortfolioTab.jsx";
import { ReviewsTab } from "@/components/admin/tabs/ReviewsTab.jsx";

const TABS = [
  { id: "bookings", label: "نوبت‌ها", icon: CalendarCheck2, component: BookingsTab },
  { id: "services", label: "خدمات و پکیج‌ها", icon: Scissors, component: ServicesTab },
  { id: "resources", label: "آرایشگرها", icon: UserCheck, component: ResourcesTab },
  { id: "portfolio", label: "نمونه‌کارها", icon: Images, component: PortfolioTab },
  { id: "reviews", label: "نظرات مشتریان", icon: MessageSquareQuote, component: ReviewsTab },
  { id: "schedules", label: "برنامه کاری", icon: CalendarClock, component: SchedulesTab },
  { id: "timeoff", label: "مرخصی و تعطیلات", icon: CalendarOff, component: TimeoffTab },
  { id: "slots", label: "اسلات‌های زمانی", icon: CalendarDays, component: SlotsTab },
  { id: "clients", label: "مشتریان", icon: Users, component: ClientsTab },
  { id: "credits", label: "بسته‌های اعتباری", icon: CreditCard, component: CreditsTab },
  { id: "events", label: "رویدادها", icon: Sparkles, component: EventsTab },
  { id: "settings", label: "تنظیمات رزرو", icon: Settings, component: SettingsTab },
];

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("bookings");
  const membership = useQuery({ queryKey: ["salon", "membership"], queryFn: getMyMembership, retry: false });
  const canManage = canManageBookings(membership.data);

  const member = membership.data?.membership ?? membership.data;
  const ActiveComponent = TABS.find((t) => t.id === activeTab)?.component ?? BookingsTab;

  return (
    <>
      <Seo title="پنل مدیریت استودیو" noindex />
      <PageHero
        eyebrow="پنل مدیریت یکپارچه"
        title="مدیریت کامل خانه داماد"
        lead="همه تغییرات این پنل مستقیماً روی سرور Joorchin ذخیره شده و با Joorchin Studio همگام است."
      />

      <Container className="py-10 sm:py-14">
        {membership.isLoading ? <Spinner label="در حال بررسی دسترسی مدیریت…" /> : null}

        {!membership.isLoading && !canManage ? (
          <div className="mx-auto max-w-xl">
            <EmptyState
              title="برای ورود به پنل مدیریت وارد شوید"
              text="دسترسی به این بخش فقط برای صاحب سایت و اعضای تیم استودیو فعال است."
              action={<Btn to="/salon/login" size="md">ورود تیم استودیو</Btn>}
            />
          </div>
        ) : null}

        {canManage ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ivory-300 bg-ivory-50 px-4 py-3">
              <div className="flex items-center gap-2.5 text-sm font-bold text-forest-900">
                <ShieldCheck className="size-4 text-brass-600" aria-hidden />
                <span>{member?.name || "مدیر استودیو"}</span>
                <span className="rounded-full bg-forest-100 px-2.5 py-0.5 text-[0.7rem] font-bold text-forest-800">متصل به Joorchin</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Btn to="/salon/appointments" variant="outline" size="sm">نمای سریع نوبت‌ها</Btn>
                <Btn to="/salon/setup" variant="ghost" size="sm">راه‌اندازی نمونه</Btn>
              </div>
            </div>

            <nav aria-label="بخش‌های پنل مدیریت" className="flex gap-2 overflow-x-auto pb-2">
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors",
                      active
                        ? "border-forest-800 bg-forest-800 text-ivory-50 shadow-sm"
                        : "border-ivory-300 bg-ivory-50 text-forest-900 hover:border-brass-400 hover:bg-ivory-100",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <section className="rounded-[1.75rem] border border-ivory-300 bg-ivory-100/45 p-5 sm:p-7">
              <ActiveComponent />
            </section>
          </div>
        ) : null}
      </Container>
    </>
  );
}
