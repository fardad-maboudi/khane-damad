import Seo from "@/components/salon/Seo.jsx";
import { Container, EmptyState, ErrorState, Reveal, Spinner } from "@/components/salon/ui.jsx";
import { FinalCta, ReviewCard } from "@/components/salon/sections.jsx";
import { ReviewsHero } from "@/components/salon/heroes.jsx";
import { averageRating } from "@/lib/salon-helpers.js";
import { useReviews } from "@/lib/salon-api.js";
import { cn } from "@/lib/utils";

export default function Reviews() {
  const { data, isLoading, isError, refetch } = useReviews();
  const items = data?.items ?? [];
  const rating = averageRating(items);
  return (
    <>
      <Seo title="نظرات مشتری‌ها" description="تجربه مشتری‌های خانه داماد از کات، ریش و پکیج داماد." />
      <ReviewsHero rating={rating} items={items} />
      <Container className="py-14 sm:py-16">
        {isLoading ? <Spinner label="در حال دریافت نظرات…" /> : null}
        {isError ? <ErrorState title="دریافت نظرات ممکن نشد" text="اتصال به سرور برقرار نشد." onRetry={() => refetch()} /> : null}
        {!isLoading && !isError && !items.length ? (
          <EmptyState title="هنوز دیدگاهی ثبت نشده است" text="به زودی تجربه مشتریان در اینجا نمایش داده می‌شود." />
        ) : null}
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((r, i) => (
            <Reveal
              key={r.id || `${r.name}-${r.date}-${i}`}
              delay={i === 0 ? 0 : ((i - 1) % 3) * 80}
              className={cn("h-full", i === 0 && "md:col-span-2")}
            >
              <ReviewCard review={r} featured={i === 0} />
            </Reveal>
          ))}
        </div>
      </Container>
      <FinalCta />
    </>
  );
}
