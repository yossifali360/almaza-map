<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use App\Models\Group;
use App\Models\Store;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\View\View;

class StoreController extends Controller
{
    public function index(): View
    {
        return view('admin.stores.index', [
            'stores' => Store::query()->with('group')->orderBy('name')->paginate(40),
        ]);
    }

    public function create(): View
    {
        return view('admin.stores.form', [
            'store' => new Store,
            'groups' => Group::orderBy('sort_order')->orderBy('name')->get(),
            'amenities' => Amenity::orderBy('title')->get(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request);
        $logoPath = null;
        if ($request->hasFile('logo')) {
            $logoPath = $request->file('logo')->storeAs(
                'stores',
                Str::uuid().'.png',
                'public'
            );
        }

        Store::create([
            ...$data,
            'logo_path' => $logoPath,
        ]);

        return redirect()->route('admin.stores.index')->with('status', 'Store created');
    }

    public function edit(Store $store): View
    {
        return view('admin.stores.form', [
            'store' => $store,
            'groups' => Group::orderBy('sort_order')->orderBy('name')->get(),
            'amenities' => Amenity::orderBy('title')->get(),
        ]);
    }

    public function update(Request $request, Store $store): RedirectResponse
    {
        $data = $this->validated($request);
        if ($request->hasFile('logo')) {
            if ($store->logo_path) {
                Storage::disk('public')->delete($store->logo_path);
            }
            $data['logo_path'] = $request->file('logo')->storeAs(
                'stores',
                Str::uuid().'.png',
                'public'
            );
        }
        $store->update($data);

        return redirect()->route('admin.stores.index')->with('status', 'Store updated');
    }

    public function destroy(Store $store): RedirectResponse
    {
        if ($store->logo_path) {
            Storage::disk('public')->delete($store->logo_path);
        }
        $store->delete();

        return redirect()->route('admin.stores.index')->with('status', 'Store deleted');
    }

    /** @return array<string, mixed> */
    private function validated(Request $request): array
    {
        $data = $request->validate([
            'group_id' => 'required|exists:groups,id',
            'name' => 'required|string|max:191',
            'amenity_id' => 'nullable|string|exists:amenities,id',
            'title_i18n_json' => 'nullable|string',
            'logo' => 'nullable|image|max:2048',
        ]);

        $titleI18n = null;
        if (! empty($data['title_i18n_json'])) {
            $titleI18n = json_decode($data['title_i18n_json'], true);
        }

        return [
            'group_id' => $data['group_id'],
            'name' => $data['name'],
            'amenity_id' => $data['amenity_id'] ?? null,
            'title_i18n' => $titleI18n,
        ];
    }
}
