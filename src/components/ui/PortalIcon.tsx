import {
  BarChart3,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Coffee,
  Flag,
  Heart,
  Image as ImageIcon,
  Laptop,
  Layers,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Tag,
  Users,
  VolumeX,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { NavItem } from '@/config/navigation';
import type { CafeCategory } from '@/types';

export function NavIcon({ name, className }: { name: NavItem['icon']; className?: string }) {
  const props = { className: className ?? 'h-4 w-4 shrink-0', 'aria-hidden': true as const };
  switch (name) {
    case 'dashboard': return <LayoutDashboard {...props} />;
    case 'storefront': return <Store {...props} />;
    case 'image': return <ImageIcon {...props} />;
    case 'book': return <BookOpen {...props} />;
    case 'tag': return <Tag {...props} />;
    case 'message': return <MessageSquare {...props} />;
    case 'chart': return <BarChart3 {...props} />;
    case 'sparkles': return <Sparkles {...props} />;
    case 'settings': return <Settings {...props} />;
    case 'check-circle': return <CheckCircle2 {...props} />;
    case 'x-circle': return <XCircle {...props} />;
    case 'users': return <Users {...props} />;
    case 'flag': return <Flag {...props} />;
    case 'layers': return <Layers {...props} />;
    case 'map-pin': return <MapPin {...props} />;
    case 'shield': return <ShieldCheck {...props} />;
    case 'clipboard': return <ClipboardCheck {...props} />;
  }
}

export function CategoryIcon({ name, className }: { name: CafeCategory['iconName']; className?: string }) {
  const props = { className: className ?? 'h-5 w-5 shrink-0', 'aria-hidden': true as const };
  switch (name) {
    case 'laptop': return <Laptop {...props} />;
    case 'book': return <BookOpen {...props} />;
    case 'heart': return <Heart {...props} />;
    case 'camera': return <Camera {...props} />;
    case 'wallet': return <Wallet {...props} />;
    case 'sun': return <Sun {...props} />;
    case 'coffee': return <Coffee {...props} />;
    case 'volume-x': return <VolumeX {...props} />;
  }
}
