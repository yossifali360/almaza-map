import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { RequireAuth } from '../components/RequireAuth'
import { AdminLayout } from '../layouts/AdminLayout'
import { CategoriesListPage, CategoryFormPage } from '../pages/categories'
import { DashboardPage } from '../pages/DashboardPage'
import { FacilitiesListPage, FacilityFormPage } from '../pages/facilities'
import { FeatureFormPage, FeaturesListPage } from '../pages/features'
import { FloorFormPage, FloorsListPage } from '../pages/floors'
import { PlacesListPage, PlaceFormPage } from '../pages/places'
import { LoginPage } from '../pages/LoginPage'
import { ShopFormPage, ShopsListPage } from '../pages/shops'
import { SubcategoriesListPage, SubcategoryFormPage } from '../pages/subcategories'
import { MapStudioPage } from '../modules/studio/MapStudioPage'

const qc = new QueryClient()

function StoreEditRedirect() {
  const { id } = useParams()
  return <Navigate to={`/shops/${id}/edit`} replace />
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
              <Route path="places" element={<PlacesListPage />} />
              <Route path="places/new" element={<PlaceFormPage />} />
              <Route path="places/:id/edit" element={<PlaceFormPage />} />
              <Route path="facilities" element={<FacilitiesListPage />} />
              <Route path="facilities/new" element={<FacilityFormPage />} />
              <Route path="facilities/:id/edit" element={<FacilityFormPage />} />
              <Route path="floors" element={<FloorsListPage />} />
              <Route path="floors/new" element={<FloorFormPage />} />
              <Route path="floors/:id/edit" element={<FloorFormPage />} />
              <Route path="categories" element={<CategoriesListPage />} />
              <Route path="categories/new" element={<CategoryFormPage />} />
              <Route path="categories/:id/edit" element={<CategoryFormPage />} />
              <Route path="subcategories" element={<SubcategoriesListPage />} />
              <Route path="subcategories/new" element={<SubcategoryFormPage />} />
              <Route path="subcategories/:id/edit" element={<SubcategoryFormPage />} />
              <Route path="shops" element={<ShopsListPage />} />
              <Route path="shops/new" element={<ShopFormPage />} />
              <Route path="shops/:id/edit" element={<ShopFormPage />} />
              <Route path="stores" element={<Navigate to="/shops" replace />} />
              <Route path="stores/new" element={<Navigate to="/shops/new" replace />} />
              <Route path="stores/:id/edit" element={<StoreEditRedirect />} />
              <Route path="features" element={<FeaturesListPage />} />
              <Route path="features/new" element={<FeatureFormPage />} />
              <Route path="features/:id/edit" element={<FeatureFormPage />} />
              <Route path="studio" element={<MapStudioPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
