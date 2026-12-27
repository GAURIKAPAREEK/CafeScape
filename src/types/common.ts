export type AsyncViewStatus = 'loading' | 'empty' | 'error' | 'ready';

export interface AsyncViewState<T> {
  status: AsyncViewStatus;
  data: T | null;
  errorMessage?: string;
  onRetry?: () => void;
}

export type PortalRole = 'customer' | 'owner' | 'admin';

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiError {
  status: number;
  message: string;
  code?: string;
  details?: Record<string, unknown>;
}

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}
