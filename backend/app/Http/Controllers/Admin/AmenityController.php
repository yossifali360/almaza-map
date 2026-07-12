<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\View\View;

class AmenityController extends Controller
{
    public function index(): View
    {
        return view('admin.amenities.index', [
            'amenities' => Amenity::query()->orderBy('title')->paginate(40),
        ]);
    }

    public function create(): View
    {
        return view('admin.amenities.form', ['amenity' => new Amenity]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'id' => 'nullable|string|max:191|unique:amenities,id',
            'title' => 'required|string|max:191',
            'icon' => 'nullable|image|max:2048',
        ]);

        $id = $data['id'] ?: (string) Str::uuid();
        $iconPath = null;

        if ($request->hasFile('icon')) {
            $iconPath = $request->file('icon')->storeAs(
                'amenities',
                Str::slug(str_replace(':', '_', $id)).'.png',
                'public'
            );
        }

        Amenity::create([
            'id' => $id,
            'title' => $data['title'],
            'icon_path' => $iconPath,
        ]);

        return redirect()->route('admin.amenities.index')->with('status', 'Amenity created');
    }

    public function edit(Amenity $amenity): View
    {
        return view('admin.amenities.form', compact('amenity'));
    }

    public function update(Request $request, Amenity $amenity): RedirectResponse
    {
        $data = $request->validate([
            'title' => 'required|string|max:191',
            'icon' => 'nullable|image|max:2048',
        ]);

        if ($request->hasFile('icon')) {
            if ($amenity->icon_path) {
                Storage::disk('public')->delete($amenity->icon_path);
            }
            $amenity->icon_path = $request->file('icon')->storeAs(
                'amenities',
                Str::slug(str_replace(':', '_', $amenity->id)).'.png',
                'public'
            );
        }

        $amenity->title = $data['title'];
        $amenity->save();

        return redirect()->route('admin.amenities.index')->with('status', 'Amenity updated');
    }

    public function destroy(Amenity $amenity): RedirectResponse
    {
        if ($amenity->icon_path) {
            Storage::disk('public')->delete($amenity->icon_path);
        }
        $amenity->delete();

        return redirect()->route('admin.amenities.index')->with('status', 'Amenity deleted');
    }
}
