import { Box, Map } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePlatformStore } from '../store/usePlatformStore';
import type { ViewMode } from '../types/platform';
import { Choices } from './Readings';

const icon = 'hidden size-4 sm:block';
const MODES: { value: ViewMode; label: string; icon: ReactNode }[] = [
  { value: '2d', label: '2D', icon: <Map className={icon} aria-hidden="true" /> },
  { value: '3d', label: '3D', icon: <Box className={icon} aria-hidden="true" /> },
];

export function ModeToggleBar() {
  const viewMode = usePlatformStore((s) => s.viewMode);
  const setViewMode = usePlatformStore((s) => s.setViewMode);
  return <Choices label="View" value={viewMode} options={MODES} onChange={setViewMode} className="shrink-0" />;
}
