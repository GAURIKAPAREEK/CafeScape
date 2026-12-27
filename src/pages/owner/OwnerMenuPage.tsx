import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmModal,
  DataTable,
  Modal,
  SampleDataNotice,
  SearchBar,
  SelectField,
  StatusText,
  TextAreaField,
  TextField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { useOwnerCafe } from '@/context/OwnerCafeContext';
import { ownerService } from '@/services/ownerService';
import type { AsyncViewStatus, OwnerMenuCategoryRecord, OwnerMenuItemRecord } from '@/types';
import { formatINR } from '@/utils/format';

export function OwnerMenuPage() {
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'items' | 'categories'>('items');
  const [categories, setCategories] = useState<OwnerMenuCategoryRecord[]>([]);
  const [items, setItems] = useState<OwnerMenuItemRecord[]>([]);
  const [loadStatus, setLoadStatus] = useState<AsyncViewStatus>('loading');
  const [search, setSearch] = useState('');

  // Inline quick price edit
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  // Menu item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OwnerMenuItemRecord | null>(null);
  const [deletingItem, setDeletingItem] = useState<OwnerMenuItemRecord | null>(null);
  const [itemError, setItemError] = useState('');
  const [itemForm, setItemForm] = useState({
    name: '',
    menuCategoryId: '',
    description: '',
    priceINR: '220',
    isVeg: true,
    isVegan: false,
    isSignature: false,
    isAvailable: true,
  });

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<OwnerMenuCategoryRecord | null>(null);
  const [deletingCat, setDeletingCat] = useState<OwnerMenuCategoryRecord | null>(null);
  const [catError, setCatError] = useState('');
  const [catForm, setCatForm] = useState({ name: '', sortOrder: '0', isActive: true });

  const load = async () => {
    if (!activeCafe) return;
    setLoadStatus('loading');
    try {
      const [cRes, mRes] = await Promise.all([
        ownerService.listMenuCategories(activeCafe.id),
        ownerService.listMenuItems(activeCafe.id),
      ]);
      setCategories(cRes.data);
      setItems(mRes.data);
      setLoadStatus('ready');
    } catch {
      setLoadStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCafe?.id]);

  const openCreateItem = () => {
    setEditingItem(null);
    setItemError('');
    setItemForm({
      name: '',
      menuCategoryId: categories[0]?.id ?? '',
      description: '',
      priceINR: '220',
      isVeg: true,
      isVegan: false,
      isSignature: false,
      isAvailable: true,
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: OwnerMenuItemRecord) => {
    setEditingItem(item);
    setItemError('');
    setItemForm({
      name: item.name,
      menuCategoryId: item.menuCategoryId ?? '',
      description: item.description,
      priceINR: String(item.priceINR),
      isVeg: item.isVeg,
      isVegan: item.isVegan,
      isSignature: item.isSignature,
      isAvailable: item.isAvailable,
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async () => {
    if (!activeCafe) return;
    setItemError('');
    try {
      const selectedCat = categories.find((c) => c.id === itemForm.menuCategoryId);
      await ownerService.saveMenuItem(activeCafe.id, {
        id: editingItem?.id,
        menuCategoryId: selectedCat ? selectedCat.id : null,
        categoryName: selectedCat ? selectedCat.name : 'Uncategorized',
        name: itemForm.name,
        description: itemForm.description,
        priceINR: Number(itemForm.priceINR),
        isVeg: itemForm.isVeg,
        isVegan: itemForm.isVegan,
        isSignature: itemForm.isSignature,
        isAvailable: itemForm.isAvailable,
      });
      await load();
      setItemModalOpen(false);
      showToast({ title: editingItem ? 'Menu item updated' : 'Menu item added' });
    } catch (err) {
      setItemError((err as Error).message);
    }
  };

  const handleQuickPriceSave = async (item: OwnerMenuItemRecord) => {
    const raw = priceDrafts[item.id];
    if (raw === undefined) return;
    const nextPrice = Number(raw);
    try {
      await ownerService.updateMenuItemPrice(item.id, nextPrice);
      setItems((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, priceINR: Math.round(nextPrice) } : m))
      );
      setPriceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      showToast({ title: 'Price updated', description: `${item.name} → ${formatINR(nextPrice)}` });
    } catch (err) {
      showToast({ title: 'Invalid price', description: (err as Error).message, variant: 'error' });
    }
  };

  const openCreateCat = () => {
    setEditingCat(null);
    setCatError('');
    setCatForm({ name: '', sortOrder: String(categories.length), isActive: true });
    setCatModalOpen(true);
  };

  const openEditCat = (cat: OwnerMenuCategoryRecord) => {
    setEditingCat(cat);
    setCatError('');
    setCatForm({ name: cat.name, sortOrder: String(cat.sortOrder), isActive: cat.isActive });
    setCatModalOpen(true);
  };

  const handleSaveCat = async () => {
    if (!activeCafe) return;
    setCatError('');
    try {
      await ownerService.saveMenuCategory(activeCafe.id, {
        id: editingCat?.id,
        name: catForm.name,
        sortOrder: Number(catForm.sortOrder) || 0,
        isActive: catForm.isActive,
      });
      await load();
      setCatModalOpen(false);
      showToast({ title: editingCat ? 'Category updated' : 'Category created' });
    } catch (err) {
      setCatError((err as Error).message);
    }
  };

  const filteredItems = items.filter(
    (it) =>
      it.name.toLowerCase().includes(search.toLowerCase()) ||
      it.categoryName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Menu, Categories & Pricing</h1>
          <p className="text-sm text-text-muted mt-1">
            Organize menu categories, edit items, and adjust INR prices inline.
          </p>
        </div>
        {activeCafe && (
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={tab === 'items' ? openCreateItem : openCreateCat}
          >
            {tab === 'items' ? 'Add menu item' : 'Add category'}
          </Button>
        )}
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : loadStatus}
        onRetry={() => void load()}
        emptyTitle="Select or submit a café listing"
        emptyDescription="Submit your café listing first to build its menu."
        emptyAction={
          <Link to="/owner/submit">
            <Button>Submit listing</Button>
          </Link>
        }
      >
        <div className="flex gap-2 border-b border-outline-soft pb-3">
          <button
            type="button"
            onClick={() => setTab('items')}
            className={`px-4 py-2 rounded-[10px] text-xs font-semibold cursor-pointer ${
              tab === 'items' ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
            }`}
          >
            Menu Items ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`px-4 py-2 rounded-[10px] text-xs font-semibold cursor-pointer ${
              tab === 'categories' ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
            }`}
          >
            Categories ({categories.length})
          </button>
        </div>

        {tab === 'items' ? (
          <div className="flex flex-col gap-4">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search menu items or categories..."
              ariaLabel="Search menu items"
            />
            <DataTable
              rows={filteredItems}
              getRowId={(r) => r.id}
              caption="Café menu items and inline pricing"
              emptyMessage="No menu items yet. Add your first drink or plate."
              columns={[
                {
                  key: 'name',
                  header: 'Item',
                  sortable: true,
                  sortValue: (r) => r.name,
                  render: (r) => (
                    <div>
                      <p className="font-semibold text-deep-espresso">
                        {r.name}
                        {r.isSignature ? ' · Signature' : ''}
                      </p>
                      <p className="text-xs text-text-muted truncate max-w-xs">
                        {r.isVegan ? 'Vegan' : r.isVeg ? 'Veg' : 'Non-veg'} · {r.description || 'No description'}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'category',
                  header: 'Category',
                  sortable: true,
                  sortValue: (r) => r.categoryName,
                  render: (r) => r.categoryName,
                },
                {
                  key: 'price',
                  header: 'Price (INR)',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.priceINR,
                  render: (r) => {
                    const draft = priceDrafts[r.id];
                    return (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={20000}
                          aria-label={`Price for ${r.name}`}
                          value={draft ?? String(r.priceINR)}
                          onChange={(e) =>
                            setPriceDrafts((p) => ({ ...p, [r.id]: e.target.value }))
                          }
                          className="w-20 rounded-[8px] border border-outline-soft bg-ivory px-2 py-1 text-right font-mono text-xs tabular-nums"
                        />
                        {draft !== undefined && draft.trim() !== '' && Number.isFinite(Number(draft)) && Number(draft) !== r.priceINR && (
                          <button
                            type="button"
                            onClick={() => void handleQuickPriceSave(r)}
                            aria-label={`Save price for ${r.name}`}
                            className="p-1 rounded bg-sage-deep text-ivory cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: 'availability',
                  header: 'Status',
                  render: (r) => (
                    <StatusText
                      status={r.isAvailable ? 'active' : 'paused'}
                      labelOverride={r.isAvailable ? 'Available' : 'Sold out'}
                    />
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div className="inline-flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEditItem(r)} aria-label={`Edit ${r.name}`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingItem(r)}
                        aria-label={`Delete ${r.name}`}
                        className="text-error hover:bg-error-container/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        ) : (
          <Card className="divide-y divide-outline-soft/70">
            {categories.length === 0 ? (
              <p className="p-6 text-sm text-text-muted">
                No menu categories yet. Create categories like Pour-Over, Espresso, or Bakery.
              </p>
            ) : (
              categories.map((cat) => (
                <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-deep-espresso">{cat.name}</p>
                    <p className="text-xs text-text-muted font-mono tabular-nums">
                      Order {cat.sortOrder} · {cat.isActive ? 'Visible' : 'Hidden'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEditCat(cat)} aria-label={`Edit ${cat.name}`}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-error"
                      onClick={() => setDeletingCat(cat)}
                      aria-label={`Delete ${cat.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </Card>
        )}
      </ViewStateBoundary>

      {/* Item Modal */}
      <Modal
        open={itemModalOpen}
        title={editingItem ? 'Edit menu item' : 'Add menu item'}
        onClose={() => setItemModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setItemModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSaveItem()}>{editingItem ? 'Save changes' : 'Add item'}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField
            label="Item name"
            required
            value={itemForm.name}
            onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
          />
          <SelectField
            label="Category"
            value={itemForm.menuCategoryId}
            onChange={(e) => setItemForm((f) => ({ ...f, menuCategoryId: e.target.value }))}
            options={[
              { value: '', label: 'Uncategorized' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <TextField
            label="Price (INR)"
            type="number"
            min={1}
            max={20000}
            required
            value={itemForm.priceINR}
            onChange={(e) => setItemForm((f) => ({ ...f, priceINR: e.target.value }))}
          />
          <TextAreaField
            label="Description"
            value={itemForm.description}
            onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.isVeg}
                onChange={(e) => setItemForm((f) => ({ ...f, isVeg: e.target.checked }))}
                className="accent-deep-espresso"
              />
              Vegetarian
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.isVegan}
                onChange={(e) => setItemForm((f) => ({ ...f, isVegan: e.target.checked }))}
                className="accent-deep-espresso"
              />
              Vegan
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.isSignature}
                onChange={(e) => setItemForm((f) => ({ ...f, isSignature: e.target.checked }))}
                className="accent-deep-espresso"
              />
              Signature item
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.isAvailable}
                onChange={(e) => setItemForm((f) => ({ ...f, isAvailable: e.target.checked }))}
                className="accent-deep-espresso"
              />
              Available now
            </label>
          </div>
          {itemError && <p className="text-xs text-error">{itemError}</p>}
        </div>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        title={editingCat ? 'Edit menu category' : 'Add menu category'}
        onClose={() => setCatModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSaveCat()}>Save category</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField
            label="Category name"
            required
            value={catForm.name}
            onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
          />
          <TextField
            label="Display order"
            type="number"
            min={0}
            value={catForm.sortOrder}
            onChange={(e) => setCatForm((f) => ({ ...f, sortOrder: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={catForm.isActive}
              onChange={(e) => setCatForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="accent-deep-espresso"
            />
            Visible on public menu
          </label>
          {catError && <p className="text-xs text-error">{catError}</p>}
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingItem)}
        title="Remove menu item?"
        description={`"${deletingItem?.name ?? ''}" will be removed from your menu.`}
        confirmLabel="Remove item"
        destructive
        onClose={() => setDeletingItem(null)}
        onConfirm={() => {
          if (!deletingItem) return;
          void ownerService
            .deleteMenuItem(deletingItem.id)
            .then(() => {
              setItems((prev) => prev.filter((it) => it.id !== deletingItem.id));
              showToast({ title: 'Menu item removed', description: deletingItem.name });
            })
            .catch((err) =>
              showToast({ title: 'Could not remove item', description: (err as Error).message, variant: 'error' })
            );
        }}
      />

      <ConfirmModal
        open={Boolean(deletingCat)}
        title="Delete category?"
        description={`Items inside "${deletingCat?.name ?? ''}" will become uncategorized.`}
        confirmLabel="Delete category"
        destructive
        onClose={() => setDeletingCat(null)}
        onConfirm={() => {
          if (!deletingCat) return;
          void ownerService
            .deleteMenuCategory(deletingCat.id)
            .then(() => {
              void load();
              showToast({ title: 'Category deleted', description: deletingCat.name });
            })
            .catch((err) =>
              showToast({ title: 'Could not delete category', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}
