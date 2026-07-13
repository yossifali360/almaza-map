import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { RequireAuth } from '../components/RequireAuth'
import { AdminLayout } from '../layouts/AdminLayout'
import { AmenitiesListPage, AmenityFormPage } from '../pages/amenities'
import { DashboardPage } from '../pages/DashboardPage'
import { DxfCommitPage, DxfImportListPage, DxfUploadPage } from '../pages/DxfImportPages'
import { FeatureFormPage, FeaturesListPage } from '../pages/features'
import { FloorFormPage, FloorsListPage } from '../pages/floors'
import { GeoJsonImportPage } from '../pages/GeoJsonImportPage'
import { GroupFormPage, GroupsListPage } from '../pages/groups'
import { LoginPage } from '../pages/LoginPage'
import { StoreFormPage, StoresListPage } from '../pages/stores'
import { MapStudioPage } from '../modules/studio/MapStudioPage'

const qc = new QueryClient()

function DxfCommitRoute() {
  const { id } = useParams()
  return <DxfCommitPage id={id!} />
}

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AdminLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="amenities" element={<AmenitiesListPage />} />
              <Route path="amenities/new" element={<AmenityFormPage />} />
              <Route path="amenities/:id/edit" element={<AmenityFormPage />} />
              <Route path="floors" element={<FloorsListPage />} />
              <Route path="floors/new" element={<FloorFormPage />} />
              <Route path="floors/:id/edit" element={<FloorFormPage />} />
              <Route path="groups" element={<GroupsListPage />} />
              <Route path="groups/new" element={<GroupFormPage />} />
              <Route path="groups/:id/edit" element={<GroupFormPage />} />
              <Route path="stores" element={<StoresListPage />} />
              <Route path="stores/new" element={<StoreFormPage />} />
              <Route path="stores/:id/edit" element={<StoreFormPage />} />
              <Route path="features" element={<FeaturesListPage />} />
              <Route path="features/new" element={<FeatureFormPage />} />
              <Route path="features/:id/edit" element={<FeatureFormPage />} />
              <Route path="studio" element={<MapStudioPage />} />
              <Route path="import/geojson" element={<GeoJsonImportPage />} />
              <Route path="import/dxf" element={<DxfImportListPage />} />
              <Route path="import/dxf/new" element={<DxfUploadPage />} />
              <Route path="import/dxf/:id" element={<DxfCommitRoute />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
