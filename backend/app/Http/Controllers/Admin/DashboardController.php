<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use App\Models\DxfImport;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function loginForm(): View
    {
        return view('admin.login');
    }

    public function login(Request $request): RedirectResponse
    {
        $token = (string) $request->input('token');
        $expected = (string) config('map.admin_token');

        if (! hash_equals($expected, $token)) {
            return back()->withErrors(['token' => 'Invalid admin token']);
        }

        $request->session()->put('admin_authenticated', true);

        return redirect()->route('admin.dashboard');
    }

    public function logout(Request $request): RedirectResponse
    {
        $request->session()->forget('admin_authenticated');

        return redirect()->route('admin.login');
    }

    public function index(): View
    {
        return view('admin.dashboard', [
            'places' => Place::count(),
            'floors' => Floor::count(),
            'amenities' => Amenity::count(),
            'features' => MapFeature::count(),
            'imports' => DxfImport::count(),
        ]);
    }

    public function seed(): RedirectResponse
    {
        \Artisan::call('map:seed-from-static');
        $output = \Artisan::output();

        return redirect()
            ->route('admin.dashboard')
            ->with('status', 'Seed finished: '.$output);
    }
}
