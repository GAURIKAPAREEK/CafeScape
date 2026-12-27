import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import { cn, formatINR } from '@/utils/format';
import { SafeImage } from './SafeImage';
import type { Cafe, CafeCategory } from '@/types';

interface CardProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  return (
    <div
      className={cn(
        'bg-surface-card border border-outline-soft rounded-[16px] shadow-[var(--shadow-card)]',
        className
      )}
    >
      {children}
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: string | number;
  detail?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: React.ReactNode;
}

export function StatCard({ label, value, detail, trend = 'neutral', icon }: StatCardProps) {
  const trendClass =
    trend === 'up'
      ? 'text-sage-deep'
      : trend === 'down'
      ? 'text-error'
      : 'text-text-muted';

  return (
    <Card className="p-6 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-text-muted">{label}</span>
        {icon && <span className="text-deep-espresso/75 shrink-0">{icon}</span>}
      </div>
      <p className="font-mono text-2xl font-medium text-deep-espresso tabular-nums tracking-tight">
        {value}
      </p>
      {detail && <p className={cn('text-xs font-medium', trendClass)}>{detail}</p>}
    </Card>
  );
}

interface CafeCardProps {
  cafe: Cafe;
  isFavourite?: boolean;
  onToggleFavourite?: (cafeId: string) => void;
  isCompared?: boolean;
  onToggleCompare?: (cafe: Cafe) => void;
}

export function CafeCard({
  cafe,
  isFavourite = false,
  onToggleFavourite,
  isCompared = false,
  onToggleCompare,
}: CafeCardProps) {
  return (
    <article className="group bg-surface-card border border-outline-soft rounded-[16px] overflow-hidden shadow-[var(--shadow-card)] flex flex-col transition-colors hover:border-deep-espresso/50">
      <div className="relative aspect-[16/10] bg-warm-cream overflow-hidden">
        <Link to={`/cafes/${cafe.slug}`} className="block w-full h-full">
          <SafeImage
            src={cafe.coverImage}
            alt={`${cafe.name} in ${cafe.locality}, Jaipur`}
            fallbackLabel={cafe.name}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </Link>
        {onToggleFavourite && (
          <button
            type="button"
            onClick={() => onToggleFavourite(cafe.id)}
            aria-label={isFavourite ? `Remove ${cafe.name} from favourites` : `Save ${cafe.name} to favourites`}
            aria-pressed={isFavourite}
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-ivory/95 text-deep-espresso flex items-center justify-center border border-outline-soft hover:bg-warm-cream transition-colors cursor-pointer"
          >
            <Heart
              className={cn('h-4 w-4', isFavourite && 'fill-deep-espresso text-deep-espresso')}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      <div className="p-5 flex flex-col gap-3 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-muted flex items-center gap-1.5 truncate">
              <span>{cafe.locality}</span>
              {cafe.distanceKm > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{cafe.distanceKm} km</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={cafe.isOpenNow ? 'text-sage-deep font-semibold' : 'text-text-muted'}>
                {cafe.isOpenNow ? 'Open' : 'Closed'}
              </span>
            </p>
            <Link to={`/cafes/${cafe.slug}`}>
              <h3 className="font-headline text-xl text-deep-espresso mt-1 group-hover:text-espresso-hover transition-colors">
                {cafe.name}
              </h3>
            </Link>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-deep-espresso tabular-nums shrink-0 pt-1">
            <Star className="h-3.5 w-3.5 fill-deep-espresso text-deep-espresso" aria-hidden="true" />
            {cafe.rating.toFixed(1)}
          </span>
        </div>

        <p className="text-sm text-text-muted leading-relaxed line-clamp-2">{cafe.description}</p>

        <p className="text-xs text-text-muted mt-auto">
          {cafe.categories.slice(0, 2).join(' · ')}
        </p>

        <div className="pt-3 border-t border-outline-soft/70 flex items-center justify-between gap-3">
          <span className="font-mono text-xs font-medium text-deep-espresso tabular-nums">
            {formatINR(cafe.priceForTwoINR)} for two
          </span>
          <div className="flex items-center gap-3">
            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(cafe)}
                aria-pressed={isCompared}
                className={cn(
                  'text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors',
                  isCompared ? 'text-sage-deep underline underline-offset-4' : 'text-text-muted hover:text-deep-espresso'
                )}
              >
                {isCompared ? 'Added' : 'Compare'}
              </button>
            )}
            <Link
              to={`/cafes/${cafe.slug}`}
              className="text-xs font-semibold text-deep-espresso hover:text-sage-deep whitespace-nowrap transition-colors"
            >
              View café →
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

interface CategoryCardProps {
  category: CafeCategory;
  icon: React.ReactNode;
  to: string;
}

export function CategoryCard({ category, icon, to }: CategoryCardProps) {
  return (
    <Link
      to={to}
      className="bg-surface-card border border-outline-soft rounded-[16px] p-4 flex items-center gap-3.5 hover:border-deep-espresso transition-colors"
    >
      <span className="w-10 h-10 rounded-[10px] bg-warm-cream text-deep-espresso flex items-center justify-center shrink-0">
        {icon}
      </span>
      <div className="min-w-0">
        <h3 className="font-headline text-base text-deep-espresso truncate">{category.name}</h3>
        <p className="text-xs text-text-muted font-mono tabular-nums truncate">
          {category.cafeCount > 0 ? `${category.cafeCount} cafés` : category.description}
        </p>
      </div>
    </Link>
  );
}
