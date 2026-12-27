import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Upload } from 'lucide-react';
import {
  Button,
  Card,
  SampleDataNotice,
  TextAreaField,
  TextField,
  useToast,
} from '@/components/ui';
import { JaipurCafeMap } from '@/components/maps/JaipurCafeMap';
import { useAuth } from '@/context/AuthContext';
import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { customerDataService } from '@/services/customerDataService';
import { ownerService } from '@/services/ownerService';
import { DEFAULT_OPENING_HOURS, WEEKDAYS, type CafeCategory, type CafeLocality, type WeeklyOpeningHours } from '@/types';
import { validateVerificationDocFile } from '@/utils/fileValidation';
import { validateJaipurCoordinates } from '@/utils/geo';

export function OwnerSubmitCafePage({ standalone = false }: { standalone?: boolean }) {
  const { user, isConfigured } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const defaultLocality = env.isSupabaseConfigured ? undefined : DEFAULT_JAIPUR_LOCALITIES[0];
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [locality, setLocality] = useState(defaultLocality?.name ?? '');
  const [address, setAddress] = useState('');
  const [pinCode, setPinCode] = useState(defaultLocality?.pinCode ?? '');
  const [latitude, setLatitude] = useState(String(defaultLocality?.lat ?? 26.9124));
  const [longitude, setLongitude] = useState(String(defaultLocality?.lng ?? 75.7973));
  const [phone, setPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [priceForTwoINR, setPriceForTwoINR] = useState('600');
  const [categories, setCategories] = useState<string[]>([]);
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [openingHours, setOpeningHours] = useState<WeeklyOpeningHours>(DEFAULT_OPENING_HOURS);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docError, setDocError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedName, setSubmittedName] = useState('');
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

  const handleLocalityChange = (nextName: string) => {
    setLocality(nextName);
    const match = localityOptions.find((l) => l.name === nextName);
    if (match) {
      setPinCode(match.pinCode);
      setLatitude(String(match.lat));
      setLongitude(String(match.lng));
    }
  };

  const toggleCategory = (catName: string) => {
    setCategories((prev) =>
      prev.includes(catName) ? prev.filter((c) => c !== catName) : [...prev, catName]
    );
  };

  const handleDocSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setDocError('');
    const file = e.target.files?.[0];
    if (!file) {
      setDocFile(null);
      return;
    }
    const check = await validateVerificationDocFile(file);
    if (!check.valid) {
      setDocError(check.error || 'Invalid document.');
      setDocFile(null);
      e.target.value = '';
      return;
    }
    setDocFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (categories.length === 0) {
      setFormError('Select at least one café category.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await ownerService.submitNewCafe(user?.id, {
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
        verificationDocFile: docFile,
      });
      setSubmittedName(res.data.name);
      showToast({
        title: 'Listing submitted for verification',
        description: `${res.data.name} is now pending admin review.`,
      });
      if (!standalone) {
        navigate('/owner', { replace: true });
      }
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedName && standalone) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <Card className="p-8 flex flex-col gap-4 items-center text-center">
          <ShieldCheck className="h-9 w-9 text-sage-deep" aria-hidden="true" />
          <h1 className="font-headline text-3xl text-deep-espresso">Submission received</h1>
          <p className="text-sm text-text-muted leading-relaxed">
            <strong>{submittedName}</strong> has been submitted with status <strong>Pending</strong>.
            It will remain hidden from public discovery until a CafeScape administrator reviews and
            approves it. Once approved, your account will unlock full owner dashboard tools.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link to="/">
              <Button variant="secondary">Back to CafeScape</Button>
            </Link>
            <Button onClick={() => setSubmittedName('')}>Submit another café</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className={standalone ? 'max-w-3xl mx-auto px-4 sm:px-6 py-10 flex flex-col gap-6' : 'max-w-3xl flex flex-col gap-6'}>
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Submit a Jaipur Café Listing</h1>
        <p className="text-sm text-text-muted mt-1">
          Every new listing remains <strong>pending</strong> until reviewed and approved by a
          CafeScape administrator.
        </p>
      </div>

      <SampleDataNotice
        source={isConfigured ? 'live' : 'sample'}
        message="Supabase is not configured yet. Submissions are saved locally in sample mode for preview."
      />

      <Card className="p-6 sm:p-8">
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-6" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Café name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Johari Courtyard Roasters"
            />
            <div className="flex flex-col gap-1.5">
              <TextField
                label="Jaipur locality"
                required
                list="jaipur-locality-suggestions"
                value={locality}
                onChange={(e) => handleLocalityChange(e.target.value)}
                placeholder="Any Jaipur locality (e.g. Mansarovar, Amer, Sanganer)"
                helperText="Enter any area in central, north, south, east, west, or outer Jaipur."
              />
              <datalist id="jaipur-locality-suggestions">
                {localityOptions.map((l) => (
                  <option key={l.id} value={l.name} />
                ))}
              </datalist>
            </div>
          </div>

          <TextAreaField
            label="About your café"
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your coffee program, seating, ambience, and what makes your Jaipur space unique."
          />

          <TextField
            label="Complete street address"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Plot 14, Sardar Patel Marg, C-Scheme, Jaipur"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TextField
              label="PIN code"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
              placeholder="302001"
              helperText="Jaipur (302xxx)"
            />
            <TextField
              label="Latitude"
              type="number"
              step="0.0001"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
            />
            <TextField
              label="Longitude"
              type="number"
              step="0.0001"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
            />
          </div>

          {(() => {
            const latNum = Number(latitude);
            const lngNum = Number(longitude);
            const check = validateJaipurCoordinates(latNum, lngNum);
            return (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-text-muted">
                  Click anywhere on the map to pin exact café coordinates within Jaipur ({check.valid ? 'valid location' : check.error}).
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
                  className="h-56 w-full rounded-[16px]"
                />
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TextField
              label="Price for two (INR)"
              type="number"
              min={50}
              max={25000}
              required
              value={priceForTwoINR}
              onChange={(e) => setPriceForTwoINR(e.target.value)}
            />
            <TextField
              label="Contact phone"
              placeholder="+91 98290 00000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <TextField
              label="Website URL"
              placeholder="https://yourcafe.in"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-deep-espresso mb-2">
              Café categories <span className="text-error">*</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {categoryOptions.map((cat) => {
                const selected = categories.includes(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.name)}
                    className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
                      selected ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso hover:bg-beige'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-deep-espresso mb-2">Opening hours</p>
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
                          setOpeningHours((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], closed: e.target.checked },
                          }))
                        }
                        className="accent-deep-espresso"
                      />
                      Closed
                    </label>
                    {!d.closed && (
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          aria-label={`${label} open time`}
                          value={d.open}
                          onChange={(e) =>
                            setOpeningHours((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], open: e.target.value },
                            }))
                          }
                          className="rounded border border-outline-soft px-2 py-1 bg-ivory"
                        />
                        <span className="text-text-muted">to</span>
                        <input
                          type="time"
                          aria-label={`${label} close time`}
                          value={d.close}
                          onChange={(e) =>
                            setOpeningHours((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], close: e.target.value },
                            }))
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-outline-soft/70">
            <TextField
              label="FSSAI number (optional)"
              value={fssaiNumber}
              onChange={(e) => setFssaiNumber(e.target.value)}
              placeholder="14-digit FSSAI license"
            />
            <TextField
              label="GST number (optional)"
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              placeholder="08ABCDE1234F1Z5"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-deep-espresso">
              Verification document (optional — PDF, JPEG, or PNG, max 10 MB)
            </label>
            <label className="flex items-center gap-3 px-4 py-3 rounded-[12px] border border-dashed border-outline-soft bg-warm-cream/40 cursor-pointer hover:bg-warm-cream">
              <Upload className="h-4 w-4 text-deep-espresso shrink-0" aria-hidden="true" />
              <span className="text-xs text-text-muted truncate">
                {docFile ? docFile.name : 'Choose FSSAI certificate, GST sheet, or shop licence'}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => void handleDocSelect(e)}
                className="sr-only"
              />
            </label>
            {docError && <p className="text-xs text-error">{docError}</p>}
            <p className="text-[11px] text-text-muted">
              Stored privately in Supabase Storage; visible only to you and CafeScape administrators.
            </p>
          </div>

          {formError && <p className="text-xs text-error font-medium">{formError}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-text-muted">
              Status on submit: <strong className="text-deep-espresso">Pending verification</strong>
            </span>
            <Button type="submit" size="lg" isLoading={submitting}>
              Submit for verification
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
