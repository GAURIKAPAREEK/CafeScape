import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pencil, Plus, Sparkles, Star, Trash2, Upload } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmModal,
  Modal,
  SafeImage,
  SampleDataNotice,
  SelectField,
  StatCard,
  StatusText,
  TextAreaField,
  TextField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { JaipurCafeMap } from '@/components/maps/JaipurCafeMap';
import { validateJaipurCoordinates } from '@/utils/geo';
import { useAuth } from '@/context/AuthContext';
import { useOwnerCafe } from '@/context/OwnerCafeContext';
import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { customerDataService, type CustomerPreferencesForm } from '@/services/customerDataService';
import {
  ownerService,
  PHOTO_GROUP_OPTIONS,
  PRESET_JAIPUR_FACILITIES,
} from '@/services/ownerService';
import {
  DEFAULT_OPENING_HOURS,
  WEEKDAYS,
  type AsyncViewStatus,
  type CafeCategory,
  type CafeLocality,
  type OwnerAiInsight,
  type OwnerDiscountType,
  type OwnerEngagementStats,
  type OwnerFacilityRecord,
  type OwnerOfferRecord,
  type OwnerOfferStatus,
  type OwnerPhotoGroup,
  type OwnerPhotoRecord,
  type OwnerReviewRecord,
  type WeeklyOpeningHours,
} from '@/types';
import { formatDateShort, formatINR } from '@/utils/format';
import { validateCafePhotoFile } from '@/utils/fileValidation';

// ---------------------------------------------------------------------------
// 1. Café Profile, Opening Hours & Facilities
// ---------------------------------------------------------------------------
export function OwnerProfilePage() {
  const { activeCafe, source, status, refreshCafes } = useOwnerCafe();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [locality, setLocality] = useState('C-Scheme');
  const [address, setAddress] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [latitude, setLatitude] = useState('26.9124');
  const [longitude, setLongitude] = useState('75.7973');
  const [phone, setPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [priceForTwoINR, setPriceForTwoINR] = useState('600');
  const [categories, setCategories] = useState<string[]>([]);
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [openingHours, setOpeningHours] = useState<WeeklyOpeningHours>(DEFAULT_OPENING_HOURS);
  const [facilities, setFacilities] = useState<OwnerFacilityRecord[]>([]);
  const [customFacility, setCustomFacility] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<CafeCategory[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_CATEGORIES
  );
  const [localityOptions, setLocalityOptions] = useState<CafeLocality[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_LOCALITIES
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      customerDataService.listActiveCategories(),
      customerDataService.listActiveLocalities(),
    ])
      .then(([catRes, locRes]) => {
        if (!active) return;
        setCategoryOptions(catRes.data);
        setLocalityOptions(locRes.data);
      })
      .catch(() => {
        if (!active) return;
        if (!env.isSupabaseConfigured) {
          setCategoryOptions(DEFAULT_JAIPUR_CATEGORIES);
          setLocalityOptions(DEFAULT_JAIPUR_LOCALITIES);
        } else {
          setCategoryOptions([]);
          setLocalityOptions([]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!activeCafe) return;
    setName(activeCafe.name);
    setDescription(activeCafe.description);
    setLocality(activeCafe.locality);
    setAddress(activeCafe.address);
    setPinCode(activeCafe.pinCode);
    setLatitude(String(activeCafe.latitude));
    setLongitude(String(activeCafe.longitude));
    setPhone(activeCafe.phone);
    setWebsiteUrl(activeCafe.websiteUrl);
    setPriceForTwoINR(String(activeCafe.priceForTwoINR));
    setCategories(activeCafe.categories);
    setFssaiNumber(activeCafe.fssaiNumber);
    setGstNumber(activeCafe.gstNumber);
    setOpeningHours(activeCafe.openingHours);
    void ownerService.listFacilities(activeCafe.id).then((res) => setFacilities(res.data));
  }, [activeCafe]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCafe) return;
    setFormError('');
    setSaving(true);
    try {
      await ownerService.updateCafeDetails(activeCafe.id, {
        name,
        description,
        locality,
        address,
        pinCode,
        latitude: Number(latitude),
        longitude: Number(longitude),
        phone,
        websiteUrl,
        priceForTwoINR: Number(priceForTwoINR),
        categories,
        fssaiNumber,
        gstNumber,
        openingHours,
      });
      await refreshCafes(activeCafe.id);
      showToast({ title: 'Café details saved' });
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const togglePresetFacility = async (key: string, label: string) => {
    if (!activeCafe) return;
    const existing = facilities.find((f) => f.facilityKey === key);
    try {
      if (existing && existing.isAvailable) {
        await ownerService.deleteFacility(existing.id);
        setFacilities((prev) => prev.filter((f) => f.id !== existing.id));
      } else {
        const saved = await ownerService.saveFacility(activeCafe.id, key, label, true, existing?.notes ?? '');
        setFacilities((prev) => {
          const rest = prev.filter((f) => f.facilityKey !== key);
          return [...rest, saved];
        });
      }
    } catch (err) {
      showToast({ title: 'Could not update facility', description: (err as Error).message, variant: 'error' });
    }
  };

  const addCustomFacility = async () => {
    if (!activeCafe || customFacility.trim().length < 2) return;
    const label = customFacility.trim();
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    try {
      const saved = await ownerService.saveFacility(activeCafe.id, key, label, true, '');
      setFacilities((prev) => [...prev.filter((f) => f.facilityKey !== key), saved]);
      setCustomFacility('');
    } catch (err) {
      showToast({ title: 'Could not add facility', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Café Profile, Hours & Facilities</h1>
          <p className="text-sm text-text-muted mt-1">
            Keep details, weekly opening hours, and guest facilities accurate.
          </p>
        </div>
        {activeCafe && <StatusText status={activeCafe.verificationStatus} />}
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={status}
        emptyTitle="No café listing yet"
        emptyDescription="Submit your café details first."
        emptyAction={<Link to="/owner/submit"><Button>Submit listing</Button></Link>}
      >
        <div className="flex flex-col gap-6">
          <Card className="p-6">
            <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextField label="Café name" required value={name} onChange={(e) => setName(e.target.value)} />
                <div className="flex flex-col gap-1.5">
                  <TextField
                    label="Locality"
                    required
                    list="owner-jaipur-locality-suggestions"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    placeholder="Any Jaipur locality (central, north, south, east, west, outer)"
                  />
                  <datalist id="owner-jaipur-locality-suggestions">
                    {localityOptions.map((l) => (
                      <option key={l.id} value={l.name} />
                    ))}
                  </datalist>
                </div>
              </div>
              <TextAreaField
                label="Description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <TextField label="Address" required value={address} onChange={(e) => setAddress(e.target.value)} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <TextField label="PIN code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
                <TextField label="Latitude" type="number" step="0.0001" value={latitude} onChange={(e) => setLatitude(e.target.value)} />
                <TextField label="Longitude" type="number" step="0.0001" value={longitude} onChange={(e) => setLongitude(e.target.value)} />
              </div>
              {(() => {
                const latNum = Number(latitude);
                const lngNum = Number(longitude);
                const check = validateJaipurCoordinates(latNum, lngNum);
                return (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-text-muted">
                      Click on the map to update your café pin within Jaipur ({check.valid ? 'valid location' : check.error}).
                    </p>
                    <JaipurCafeMap
                      cafes={[]}
                      pickMode
                      pickedCoords={check.valid ? { lat: latNum, lng: lngNum } : null}
                      onPickCoordinates={(lat, lng) => {
                        setLatitude(String(lat));
                        setLongitude(String(lng));
                      }}
                      fitToCafes={false}
                      className="h-52 w-full rounded-[16px]"
                    />
                  </div>
                );
              })()}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <TextField label="Price for two (INR)" type="number" value={priceForTwoINR} onChange={(e) => setPriceForTwoINR(e.target.value)} />
                <TextField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <TextField label="Website URL" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} />
              </div>

              <div>
                <p className="text-xs font-semibold text-deep-espresso mb-2">Categories</p>
                <div className="flex flex-wrap gap-2">
                  {categoryOptions.map((cat) => {
                    const active = categories.includes(cat.name);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() =>
                          setCategories((prev) =>
                            prev.includes(cat.name) ? prev.filter((c) => c !== cat.name) : [...prev, cat.name]
                          )
                        }
                        className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer ${
                          active ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-deep-espresso mb-2">Weekly opening hours</p>
                <div className="border border-outline-soft rounded-[12px] divide-y divide-outline-soft/70 overflow-hidden">
                  {WEEKDAYS.map(({ key, label }) => {
                    const d = openingHours[key];
                    return (
                      <div key={key} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-deep-espresso w-24">{label}</span>
                        <label className="inline-flex items-center gap-1.5 text-text-muted cursor-pointer">
                          <input
                            type="checkbox"
                            checked={d.closed}
                            onChange={(e) =>
                              setOpeningHours((p) => ({ ...p, [key]: { ...p[key], closed: e.target.checked } }))
                            }
                            className="accent-deep-espresso"
                          />
                          Closed
                        </label>
                        {!d.closed && (
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              aria-label={`${label} open`}
                              value={d.open}
                              onChange={(e) =>
                                setOpeningHours((p) => ({ ...p, [key]: { ...p[key], open: e.target.value } }))
                              }
                              className="rounded border border-outline-soft px-2 py-1 bg-ivory"
                            />
                            <span className="text-text-muted">to</span>
                            <input
                              type="time"
                              aria-label={`${label} close`}
                              value={d.close}
                              onChange={(e) =>
                                setOpeningHours((p) => ({ ...p, [key]: { ...p[key], close: e.target.value } }))
                              }
                              className="rounded border border-outline-soft px-2 py-1 bg-ivory"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {formError && <p className="text-xs text-error">{formError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {activeCafe?.verificationStatus === 'rejected' && (
                  <Button
                    variant="sage"
                    onClick={() =>
                      void ownerService
                        .resubmitRejectedCafe(activeCafe.id)
                        .then(() => refreshCafes(activeCafe.id))
                        .then(() => showToast({ title: 'Resubmitted for review' }))
                    }
                  >
                    Resubmit for verification
                  </Button>
                )}
                <Button type="submit" isLoading={saving} className="ml-auto">
                  Save profile & hours
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-6 flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-xl text-deep-espresso">Facilities & Amenities</h2>
              <p className="text-xs text-text-muted mt-0.5">
                Guests filter Jaipur cafés by these tags.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESET_JAIPUR_FACILITIES.map((fac) => {
                const enabled = facilities.some((f) => f.facilityKey === fac.key && f.isAvailable);
                return (
                  <button
                    key={fac.key}
                    type="button"
                    onClick={() => void togglePresetFacility(fac.key, fac.label)}
                    className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer transition-colors ${
                      enabled ? 'bg-sage-deep text-ivory' : 'bg-warm-cream text-deep-espresso hover:bg-beige'
                    }`}
                  >
                    {enabled ? '✓ ' : '+ '}
                    {fac.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-outline-soft/70 items-end">
              <TextField
                label="Add custom facility"
                placeholder="e.g. Board games, Cold brew flights"
                value={customFacility}
                onChange={(e) => setCustomFacility(e.target.value)}
                className="flex-1 min-w-[200px]"
              />
              <Button variant="secondary" size="sm" onClick={() => void addCustomFacility()}>
                Add facility
              </Button>
            </div>
            {facilities.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {facilities
                  .filter((f) => !PRESET_JAIPUR_FACILITIES.some((p) => p.key === f.facilityKey))
                  .map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-[10px] bg-warm-cream text-xs text-deep-espresso"
                    >
                      {f.label}
                      <button
                        type="button"
                        aria-label={`Remove ${f.label}`}
                        onClick={() =>
                          void ownerService
                            .deleteFacility(f.id)
                            .then(() => setFacilities((prev) => prev.filter((x) => x.id !== f.id)))
                        }
                        className="text-text-muted hover:text-error cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </Card>
        </div>
      </ViewStateBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Photo Gallery (Upload & Delete with strict MIME/Size/Magic-Byte Checks)
// ---------------------------------------------------------------------------
export function OwnerGalleryPage() {
  const { user } = useAuth();
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const { showToast } = useToast();

  const [photos, setPhotos] = useState<OwnerPhotoRecord[]>([]);
  const [loadStatus, setLoadStatus] = useState<AsyncViewStatus>('loading');
  const [caption, setCaption] = useState('');
  const [photoGroup, setPhotoGroup] = useState<OwnerPhotoGroup>('Interior');
  const [isCover, setIsCover] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<OwnerPhotoRecord | null>(null);

  const load = async () => {
    if (!activeCafe) return;
    setLoadStatus('loading');
    try {
      const res = await ownerService.listPhotos(activeCafe.id);
      setPhotos(res.data);
      setLoadStatus('ready');
    } catch {
      setLoadStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCafe?.id]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const check = await validateCafePhotoFile(file);
    if (!check.valid) {
      setUploadError(check.error || 'Invalid image file.');
      setSelectedFile(null);
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCafe || !selectedFile) {
      setUploadError('Choose a JPEG, PNG, or WebP image (max 5 MB).');
      return;
    }
    setUploadError('');
    setUploading(true);
    try {
      await ownerService.uploadPhoto({
        cafeId: activeCafe.id,
        userId: user?.id,
        file: selectedFile,
        caption,
        photoGroup,
        isCover,
      });
      setSelectedFile(null);
      setCaption('');
      setIsCover(false);
      await load();
      showToast({ title: 'Photo uploaded' });
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Photo Gallery</h1>
        <p className="text-sm text-text-muted mt-1">
          Upload verified JPEG, PNG, or WebP photos (max 5 MB each) and choose your cover image.
        </p>
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : loadStatus}
        emptyTitle="No café listing selected"
        emptyAction={<Link to="/owner/submit"><Button>Submit listing</Button></Link>}
      >
        <div className="flex flex-col gap-6">
          <Card className="p-6">
            <form onSubmit={(e) => void handleUpload(e)} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-4 flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-deep-espresso">Image file</label>
                <label className="flex items-center gap-2 px-3 py-2.5 rounded-[10px] border border-dashed border-outline-soft bg-warm-cream/40 cursor-pointer text-xs text-text-muted truncate hover:bg-warm-cream">
                  <Upload className="h-4 w-4 shrink-0 text-deep-espresso" aria-hidden="true" />
                  <span className="truncate">{selectedFile ? selectedFile.name : 'Choose JPEG, PNG, or WebP'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />
                </label>
              </div>
              <TextField
                label="Caption"
                placeholder="Sunlit courtyard morning"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="md:col-span-4"
              />
              <SelectField
                label="Group"
                value={photoGroup}
                onChange={(e) => setPhotoGroup(e.target.value as OwnerPhotoGroup)}
                options={PHOTO_GROUP_OPTIONS.map((g) => ({ value: g, label: g }))}
                className="md:col-span-2"
              />
              <Button type="submit" isLoading={uploading} className="md:col-span-2">
                Upload
              </Button>
              <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCover}
                    onChange={(e) => setIsCover(e.target.checked)}
                    className="accent-deep-espresso"
                  />
                  Set as primary cover photo
                </label>
                {uploadError && <p className="text-xs text-error">{uploadError}</p>}
              </div>
            </form>
          </Card>

          {photos.length === 0 ? (
            <Card className="p-8 text-center text-sm text-text-muted">
              No photos uploaded yet. Add at least 3 photos to help your listing stand out.
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {photos.map((photo) => (
                <Card key={photo.id} className="overflow-hidden flex flex-col">
                  <div className="aspect-[4/3] bg-warm-cream">
                    <SafeImage src={photo.publicUrl} alt={photo.caption} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-deep-espresso truncate">{photo.caption || 'Café photo'}</p>
                        <p className="text-xs text-text-muted">{photo.photoGroup}</p>
                      </div>
                      {photo.isCover && <span className="text-xs font-semibold text-sage-deep shrink-0">Cover</span>}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-soft/70">
                      {!photo.isCover ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void ownerService
                              .setCoverPhoto(photo.cafeId, photo.id)
                              .then(() => load())
                              .then(() => showToast({ title: 'Cover photo updated' }))
                              .catch((err) =>
                                showToast({ title: 'Could not update cover', description: (err as Error).message, variant: 'error' })
                              )
                          }
                        >
                          Make cover
                        </Button>
                      ) : (
                        <span className="text-xs text-text-muted">Primary image</span>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-error"
                        aria-label={`Delete ${photo.caption}`}
                        onClick={() => setDeleting(photo)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </ViewStateBoundary>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete photo?"
        description="This permanently removes the photo from your gallery and storage bucket."
        confirmLabel="Delete photo"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          void ownerService
            .deletePhoto(deleting)
            .then(() => {
              setPhotos((prev) => prev.filter((p) => p.id !== deleting.id));
              showToast({ title: 'Photo deleted' });
            })
            .catch((err) =>
              showToast({ title: 'Could not delete photo', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Offers & Promotions CRUD
// ---------------------------------------------------------------------------
export function OwnerOffersPage() {
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const { showToast } = useToast();

  const [offers, setOffers] = useState<OwnerOfferRecord[]>([]);
  const [loadStatus, setLoadStatus] = useState<AsyncViewStatus>('loading');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OwnerOfferRecord | null>(null);
  const [deleting, setDeleting] = useState<OwnerOfferRecord | null>(null);
  const [formError, setFormError] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    code: '',
    title: '',
    description: '',
    discountType: 'percentage' as OwnerDiscountType,
    discountValue: '15',
    minSpendINR: '300',
    maxRedemptions: '',
    startsAt: today,
    endsAt: nextMonth,
    status: 'active' as OwnerOfferStatus,
  });

  const load = async () => {
    if (!activeCafe) return;
    setLoadStatus('loading');
    try {
      const res = await ownerService.listOffers(activeCafe.id);
      setOffers(res.data);
      setLoadStatus('ready');
    } catch {
      setLoadStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCafe?.id]);

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setForm({
      code: '',
      title: '',
      description: '',
      discountType: 'percentage',
      discountValue: '15',
      minSpendINR: '300',
      maxRedemptions: '',
      startsAt: today,
      endsAt: nextMonth,
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (o: OwnerOfferRecord) => {
    setEditing(o);
    setFormError('');
    setForm({
      code: o.code,
      title: o.title,
      description: o.description,
      discountType: o.discountType,
      discountValue: String(o.discountValue),
      minSpendINR: String(o.minSpendINR),
      maxRedemptions: o.maxRedemptions ? String(o.maxRedemptions) : '',
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      status: o.status,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!activeCafe) return;
    setFormError('');
    try {
      await ownerService.saveOffer(activeCafe.id, {
        id: editing?.id,
        code: form.code,
        title: form.title,
        description: form.description,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minSpendINR: Number(form.minSpendINR) || 0,
        maxRedemptions: form.maxRedemptions ? Number(form.maxRedemptions) : null,
        startsAt: form.startsAt,
        endsAt: form.endsAt,
        status: form.status,
      });
      await load();
      setModalOpen(false);
      showToast({ title: editing ? 'Offer updated' : 'Offer created' });
    } catch (err) {
      setFormError((err as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Offers & Promotions</h1>
          <p className="text-sm text-text-muted mt-1">
            Create coupon codes, pause campaigns, and monitor actual redemptions.
          </p>
        </div>
        {activeCafe && (
          <Button leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={openCreate}>
            Create offer
          </Button>
        )}
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : loadStatus}
        emptyTitle="No café listing yet"
        emptyAction={<Link to="/owner/submit"><Button>Submit listing</Button></Link>}
      >
        {offers.length === 0 ? (
          <Card className="p-8 text-center text-sm text-text-muted">
            No offers created yet. Launch your first Jaipur promotion to attract weekday guests.
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {offers.map((offer) => (
              <Card key={offer.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs font-semibold text-deep-espresso bg-warm-cream px-2.5 py-1 rounded">
                    {offer.code}
                  </code>
                  <StatusText
                    status={offer.status === 'draft' ? 'pending' : offer.status}
                    labelOverride={offer.status === 'draft' ? 'Draft' : undefined}
                  />
                </div>
                <div>
                  <h2 className="font-headline text-xl text-deep-espresso">{offer.title}</h2>
                  <p className="text-sm text-text-muted mt-1">{offer.description}</p>
                </div>
                <p className="text-xs text-text-muted font-mono tabular-nums">
                  {offer.discountType === 'percentage'
                    ? `${offer.discountValue}% off`
                    : `${formatINR(offer.discountValue)} off`}{' '}
                  · {offer.redemptionCount} redeemed · Valid {formatDateShort(offer.startsAt)} – {formatDateShort(offer.endsAt)}
                </p>
                <div className="pt-3 border-t border-outline-soft/70 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={offer.status === 'flagged'}
                    title={offer.status === 'flagged' ? 'Flagged offers require administrator review' : undefined}
                    onClick={() => {
                      const next: OwnerOfferStatus = offer.status === 'active' ? 'paused' : 'active';
                      void ownerService
                        .updateOfferStatus(offer.id, next)
                        .then(() => load())
                        .then(() => showToast({ title: `Offer ${next}` }))
                        .catch((err) =>
                          showToast({ title: 'Could not update offer', description: (err as Error).message, variant: 'error' })
                        );
                    }}
                  >
                    {offer.status === 'flagged' ? 'Flagged' : offer.status === 'active' ? 'Pause' : 'Activate'}
                  </Button>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(offer)} aria-label={`Edit ${offer.code}`}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-error"
                      onClick={() => setDeleting(offer)}
                      aria-label={`Delete ${offer.code}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </ViewStateBoundary>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit offer' : 'Create offer'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()}>Save offer</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              label="Promo code"
              required
              placeholder="MORNING15"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
            />
            <SelectField
              label="Discount type"
              value={form.discountType}
              onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value as OwnerDiscountType }))}
              options={[
                { value: 'percentage', label: 'Percentage (%)' },
                { value: 'flat_inr', label: 'Flat INR (₹)' },
                { value: 'combo', label: 'Combo deal' },
              ]}
            />
          </div>
          <TextField
            label="Offer title"
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
          <TextAreaField
            label="Description"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <div className="grid grid-cols-3 gap-3">
            <TextField
              label="Value"
              type="number"
              min={1}
              value={form.discountValue}
              onChange={(e) => setForm((f) => ({ ...f, discountValue: e.target.value }))}
            />
            <TextField
              label="Min spend (₹)"
              type="number"
              min={0}
              value={form.minSpendINR}
              onChange={(e) => setForm((f) => ({ ...f, minSpendINR: e.target.value }))}
            />
            <TextField
              label="Max uses"
              type="number"
              min={1}
              placeholder="Optional"
              value={form.maxRedemptions}
              onChange={(e) => setForm((f) => ({ ...f, maxRedemptions: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Starts"
              type="date"
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
            />
            <TextField
              label="Ends"
              type="date"
              value={form.endsAt}
              onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
            />
          </div>
          {formError && <p className="text-xs text-error">{formError}</p>}
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete offer?"
        description={`Remove promo code "${deleting?.code ?? ''}"?`}
        confirmLabel="Delete offer"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          void ownerService
            .deleteOffer(deleting.id)
            .then(() => {
              setOffers((prev) => prev.filter((o) => o.id !== deleting.id));
              showToast({ title: 'Offer deleted' });
            })
            .catch((err) =>
              showToast({ title: 'Could not delete offer', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Customer Reviews & Owner Replies (per-review draft state)
// ---------------------------------------------------------------------------
export function OwnerReviewsPage() {
  const { user } = useAuth();
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const { showToast } = useToast();

  const [reviews, setReviews] = useState<OwnerReviewRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'unanswered' | 'replied'>('all');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [loadStatus, setLoadStatus] = useState<AsyncViewStatus>('loading');

  const load = async () => {
    if (!activeCafe) return;
    setLoadStatus('loading');
    try {
      const res = await ownerService.listReviews(activeCafe.id);
      setReviews(res.data);
      setLoadStatus('ready');
    } catch {
      setLoadStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCafe?.id]);

  const handlePublishReply = async (rev: OwnerReviewRecord) => {
    if (!activeCafe) return;
    const text = (drafts[rev.id] ?? '').trim();
    try {
      const saved = await ownerService.replyToReview({
        cafeId: activeCafe.id,
        reviewId: rev.id,
        responderId: user?.id,
        responseText: text,
      });
      setReviews((prev) =>
        prev.map((r) => (r.id === rev.id ? { ...r, ownerReply: saved, repliedAt: new Date().toISOString() } : r))
      );
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[rev.id];
        return copy;
      });
      setEditingReplyId(null);
      showToast({ title: 'Reply published' });
    } catch (err) {
      showToast({ title: 'Could not publish reply', description: (err as Error).message, variant: 'error' });
    }
  };

  const visible = reviews.filter((r) => {
    if (filter === 'unanswered') return !r.ownerReply;
    if (filter === 'replied') return Boolean(r.ownerReply);
    return true;
  });

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Customer Reviews</h1>
        <p className="text-sm text-text-muted mt-1">
          Respond to Jaipur guests directly on your public listing.
        </p>
      </div>

      <SampleDataNotice source={source} />

      <div className="flex flex-wrap gap-2">
        {(['all', 'unanswered', 'replied'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3.5 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer capitalize ${
              filter === key ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
            }`}
          >
            {key === 'unanswered' ? 'Needs reply' : key}
          </button>
        ))}
      </div>

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : loadStatus === 'ready' && visible.length === 0 ? 'empty' : loadStatus}
        emptyTitle="No matching reviews"
        emptyDescription="Customer reviews for this filter will appear here."
      >
        <div className="flex flex-col gap-4">
          {visible.map((rev) => {
            const isEditingReply = editingReplyId === rev.id;
            return (
              <Card key={rev.id} className="p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-full bg-warm-cream text-deep-espresso text-xs font-semibold flex items-center justify-center">
                      {rev.authorInitials}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-deep-espresso">{rev.authorName}</p>
                      <p className="text-xs text-text-muted">{formatDateShort(rev.createdAt)}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-deep-espresso tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-deep-espresso" aria-hidden="true" />
                    {rev.rating.toFixed(1)}
                  </span>
                </div>
                <p className="text-sm text-charcoal leading-relaxed">{rev.comment}</p>

                {rev.ownerReply && !isEditingReply ? (
                  <div className="pt-3 border-t border-outline-soft/70 flex flex-wrap items-start justify-between gap-2">
                    <p className="text-xs text-sage-deep leading-relaxed">
                      <strong>Your reply:</strong> {rev.ownerReply}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingReplyId(rev.id);
                        setDrafts((p) => ({ ...p, [rev.id]: rev.ownerReply ?? '' }));
                      }}
                      className="text-xs font-semibold text-deep-espresso hover:underline cursor-pointer"
                    >
                      Edit reply
                    </button>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-outline-soft/70 flex flex-col gap-2">
                    <TextAreaField
                      label={rev.ownerReply ? 'Edit reply' : 'Reply to guest'}
                      rows={2}
                      value={drafts[rev.id] ?? ''}
                      onChange={(e) => setDrafts((p) => ({ ...p, [rev.id]: e.target.value }))}
                      placeholder="Thank them for visiting and mention any updates..."
                    />
                    <div className="flex gap-2 justify-end">
                      {isEditingReply && (
                        <Button variant="secondary" size="sm" onClick={() => setEditingReplyId(null)}>
                          Cancel
                        </Button>
                      )}
                      <Button size="sm" onClick={() => void handlePublishReply(rev)}>
                        Publish reply
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </ViewStateBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Customer Engagement Analytics (ACTUAL recorded data ONLY)
// ---------------------------------------------------------------------------
export function OwnerAnalyticsPage() {
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const [stats, setStats] = useState<OwnerEngagementStats | null>(null);
  const [loadStatus, setLoadStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    if (!activeCafe) return;
    let active = true;
    setLoadStatus('loading');
    void ownerService
      .getEngagementStats(activeCafe.id)
      .then((res) => {
        if (!active) return;
        setStats(res.data);
        setLoadStatus('ready');
      })
      .catch(() => {
        if (active) setLoadStatus('error');
      });
    return () => {
      active = false;
    };
  }, [activeCafe]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Engagement & Interactions</h1>
        <p className="text-sm text-text-muted mt-1">
          Metrics reflect only actual recorded database activity — no estimated revenue or footfall.
        </p>
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : loadStatus}
        emptyTitle="No listing selected"
        emptyAction={<Link to="/owner/submit"><Button>Submit listing</Button></Link>}
      >
        {stats && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Profile views (30d)" value={String(stats.profileViews30d)} detail="Recorded impressions" />
              <StatCard label="Map clicks (30d)" value={String(stats.mapClicks30d)} detail="Leaflet map interactions" />
              <StatCard label="Favourites saved" value={String(stats.favouritesCount)} detail="Total customer saves" />
              <StatCard label="Offer redemptions" value={String(stats.redemptionsCount)} detail={`${stats.activeOffersCount} active offers`} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-6 p-6 flex flex-col gap-4">
                <h2 className="font-headline text-xl text-deep-espresso">Rating Distribution</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.ratingBreakdown} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAE0D2" />
                      <XAxis dataKey="rating" tickFormatter={(v) => `${v}★`} tick={{ fill: '#50443F', fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fill: '#50443F', fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Reviews" fill="#3B2314" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="lg:col-span-6 p-6 flex flex-col gap-3">
                <h2 className="font-headline text-xl text-deep-espresso">Offer Performance</h2>
                {stats.offerStats.length === 0 ? (
                  <p className="text-sm text-text-muted py-6">No offers recorded for this listing yet.</p>
                ) : (
                  <div className="divide-y divide-outline-soft/70">
                    {stats.offerStats.map((o) => (
                      <div key={o.offerId} className="py-3 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <p className="font-semibold text-deep-espresso">{o.title}</p>
                          <p className="text-xs text-text-muted font-mono">{o.code}</p>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-sage-deep">
                          {o.redemptionCount} redeemed
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
      </ViewStateBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. AI Business Insights (FastAPI LLM or honest deterministic data audit)
// ---------------------------------------------------------------------------
export function OwnerAiAssistantPage() {
  const { activeCafe, source, status: cafeStatus } = useOwnerCafe();
  const [answer, setAnswer] = useState('');
  const [insights, setInsights] = useState<OwnerAiInsight[]>([]);
  const [insightSource, setInsightSource] = useState<'live' | 'sample'>('sample');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);

  const loadInsights = async (customPrompt?: string) => {
    if (!activeCafe) return;
    setLoading(true);
    try {
      const [statsRes, menuRes, catRes, photoRes, facRes] = await Promise.all([
        ownerService.getEngagementStats(activeCafe.id),
        ownerService.listMenuItems(activeCafe.id),
        ownerService.listMenuCategories(activeCafe.id),
        ownerService.listPhotos(activeCafe.id),
        ownerService.listFacilities(activeCafe.id),
      ]);
      const res = await ownerService.getAiBusinessInsights({
        cafe: activeCafe,
        stats: statsRes.data,
        menuCount: menuRes.data.length,
        categoryCount: catRes.data.length,
        photoCount: photoRes.data.length,
        hasCoverPhoto: photoRes.data.some((p) => p.isCover),
        facilityCount: facRes.data.length,
        customPrompt,
      });
      setInsightSource(res.source);
      setAnswer(res.data.answer);
      setInsights(res.data.insights);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInsights();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCafe?.id]);

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">AI Business Insights</h1>
        <p className="text-sm text-text-muted mt-1">
          Practical recommendations built strictly from your café’s authorized listing and engagement data.
        </p>
      </div>

      <SampleDataNotice
        source={insightSource === 'live' ? 'live' : source === 'live' ? 'sample' : 'sample'}
        message="Showing checklist insights derived from your real listing records until the FastAPI server-side LLM endpoint is configured."
      />

      <ViewStateBoundary
        status={cafeStatus === 'empty' ? 'empty' : 'ready'}
        emptyTitle="No listing selected"
        emptyAction={<Link to="/owner/submit"><Button>Submit listing</Button></Link>}
      >
        <Card className="p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadInsights(prompt);
            }}
            className="flex flex-col sm:flex-row gap-3 items-end"
          >
            <TextField
              label="Ask about your café analytics or reviews"
              placeholder="e.g. What are customers appreciating most about my café?"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="flex-1 w-full"
            />
            <Button type="submit" isLoading={loading} leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}>
              Ask assistant
            </Button>
          </form>
          {answer && (
            <div className="mt-4 pt-4 border-t border-outline-soft/70 text-sm text-deep-espresso leading-relaxed">
              <p className="text-xs font-semibold text-sage-deep mb-1">Assistant response</p>
              <p>{answer}</p>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {insights.map((ins) => (
            <Card key={ins.id} className="p-5 flex flex-col gap-2">
              <span className="text-xs font-semibold text-sage-deep capitalize">
                {ins.category} · {ins.source === 'llm' ? 'AI insight' : 'Listing data check'}
              </span>
              <h2 className="font-headline text-lg text-deep-espresso">{ins.title}</h2>
              <p className="text-sm text-text-muted">{ins.summary}</p>
              <p className="text-xs font-medium text-deep-espresso pt-2 border-t border-outline-soft/70">
                Next step: {ins.suggestedAction}
              </p>
            </Card>
          ))}
        </div>
      </ViewStateBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Owner Account Settings
// ---------------------------------------------------------------------------
export function OwnerSettingsPage() {
  const { user, requestPasswordReset, signOut } = useAuth();
  const { showToast } = useToast();
  const [source, setSource] = useState<'live' | 'sample'>('sample');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState<CustomerPreferencesForm>({
    fullName: user?.fullName ?? '',
    phone: '',
    city: 'Jaipur',
    preferredLocalities: [],
    preferredVibes: [],
    maxBudgetINR: null,
    emailOffersOptIn: true,
    reviewReplyAlerts: true,
  });

  useEffect(() => {
    let active = true;
    void customerDataService
      .getProfileAndPreferences(user?.id ?? '', user?.fullName ?? 'Café Owner')
      .then((res) => {
        if (!active) return;
        setSource(res.source);
        setForm(res.data);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.fullName]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await customerDataService.saveProfileAndPreferences(user?.id ?? '', form);
      showToast({ title: 'Owner account settings saved' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Account Settings</h1>
        <p className="text-sm text-text-muted mt-1">
          Update your contact profile, alert preferences, and password.
        </p>
      </div>

      <SampleDataNotice source={source} />

      <Card className="p-6">
        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Owner full name"
              required
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
            />
            <TextField
              label="Phone number"
              placeholder="+91 98290 00000"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField label="Email" type="email" value={user?.email ?? ''} disabled />
            <TextField label="Account role (server-managed)" value={user?.role ?? 'owner'} disabled />
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={form.reviewReplyAlerts}
              onChange={(e) => setForm((f) => ({ ...f, reviewReplyAlerts: e.target.checked }))}
              className="accent-deep-espresso"
            />
            Notify me when guests post new reviews or listings change status
          </label>
          {error && <p className="text-xs text-error">{error}</p>}
          <div className="flex flex-wrap justify-between gap-3 pt-3 border-t border-outline-soft/70">
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!user?.email) return;
                  void requestPasswordReset(user.email).then((r) =>
                    showToast(
                      r.error
                        ? { title: 'Could not send reset', description: r.error, variant: 'error' }
                        : { title: 'Password reset email sent', description: user.email }
                    )
                  );
                }}
              >
                Send password reset
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
            <Button type="submit" isLoading={saving}>
              Save settings
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
