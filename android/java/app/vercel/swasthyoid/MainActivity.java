package app.vercel.swasthyoid;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import org.json.JSONException;

/** The live site in a window of its own, plus what a page cannot do by itself: the phone's alarm, the camera, saving a file, printing. */
public final class MainActivity extends Activity {
    static final String PATH = "path";
    private static final String HOST = "swasthyoid.vercel.app", HOME = "https://" + HOST, ASKED = "asked";
    private static final int PICK = 1, SAVE = 2, NOTICES = 3;

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private Uri photo;
    private byte[] saving;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Photos.clear(this);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.addJavascriptInterface(new Phone(), "SwasthyoPhone"); // safe only because no other site is ever opened in here (Pages)
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files());
        setContentView(web);
        try {
            Alarms.schedule(this, System.currentTimeMillis()); // a forced stop takes the alarms away: opening the app brings them back
        } catch (JSONException broken) {
            throw new IllegalStateException(broken);
        }
        open(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.hasExtra(PATH)) open(i);
    }

    private void open(Intent i) {
        String path = i.getStringExtra(PATH);
        web.loadUrl(HOME + (path != null && path.startsWith("/patient") ? path : "/patient"));
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        changed(); // the person may come back from the phone's settings
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // the sign-in outlives the app being closed
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private void changed() {
        web.evaluateJavascript("window.dispatchEvent(new Event('swasthyoid-phone'))", null);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] answers) {
        if (code == NOTICES) changed();
    }

    private void start(Intent i) {
        try {
            startActivity(i);
        } catch (ActivityNotFoundException none) {
            say(R.string.no_app);
        }
    }

    private void say(int words) {
        Toast.makeText(this, words, Toast.LENGTH_LONG).show();
    }

    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri to = r.getUrl();
            String scheme = String.valueOf(to.getScheme());
            if (scheme.equals("https") && HOST.equals(to.getAuthority())) return false;
            if (scheme.equals("tel")) start(new Intent(Intent.ACTION_DIAL, to)); // shows the number; the person presses call
            else if (scheme.equals("https") || scheme.equals("mailto")) start(new Intent(Intent.ACTION_VIEW, to));
            return true;
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame() || isFinishing()) return;
            v.setVisibility(View.INVISIBLE);
            new AlertDialog.Builder(MainActivity.this).setMessage(R.string.offline).setCancelable(false)
                .setPositiveButton(R.string.retry, (d, w) -> { v.setVisibility(View.VISIBLE); v.reload(); })
                .setNegativeButton(R.string.close, (d, w) -> finish()).show();
        }
    }

    private final class Files extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams asked) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            String[] types = Arrays.stream(asked.getAcceptTypes()).flatMap(x -> Arrays.stream(x.split(","))).map(String::trim).filter(x -> x.contains("/")).toArray(String[]::new);
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, asked.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            if (types.length > 0) pick.putExtra(Intent.EXTRA_MIME_TYPES, types);
            Intent choose = Intent.createChooser(pick, null);
            photo = Photos.fresh();
            if (Arrays.stream(types).anyMatch(x -> x.startsWith("image/"))) {
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                camera.setClipData(ClipData.newRawUri("", photo));
                choose.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
            }
            try {
                startActivityForResult(choose, PICK);
            } catch (ActivityNotFoundException none) {
                picking = null;
                say(R.string.no_app);
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == PICK && picking != null) {
            picking.onReceiveValue(result == RESULT_OK ? picked(data) : null);
            picking = null;
        }
        if (code == SAVE) {
            if (result == RESULT_OK && data != null && data.getData() != null) say(write(data.getData()) ? R.string.saved : R.string.not_saved);
            saving = null;
        }
    }

    private Uri[] picked(Intent data) {
        ClipData many = data == null ? null : data.getClipData();
        if (many != null && many.getItemCount() > 0) {
            Uri[] all = new Uri[many.getItemCount()];
            for (int i = 0; i < all.length; i++) all[i] = many.getItemAt(i).getUri();
            return all;
        }
        if (data != null && data.getData() != null) return new Uri[] {data.getData()};
        return Photos.file(this, photo).length() > 0 ? new Uri[] {photo} : null; // the camera answers with the file alone
    }

    private boolean write(Uri to) {
        if (saving == null) return false; // the phone ended the app while the person chose a place
        try (OutputStream out = getContentResolver().openOutputStream(to)) {
            out.write(saving);
            return true;
        } catch (IOException | RuntimeException failed) {
            return false;
        }
    }

    /** What the page can ask for (web/src/alarm.ts, web/src/save.ts). Called on a thread of the WebView's own. */
    private final class Phone {
        /** "default": not asked yet; else "granted" or "denied", as the browser's Notification.permission. */
        @JavascriptInterface
        public String state() {
            if (Alarms.allowed(MainActivity.this)) return "granted";
            boolean canAsk = Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
                && (!Alarms.kept(MainActivity.this).getBoolean(ASKED, false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS));
            return canAsk ? "default" : "denied";
        }

        /** The answer comes as the window event "swasthyoid-phone". */
        @JavascriptInterface
        public void ask() {
            if (Build.VERSION.SDK_INT < 33) return; // state() is never "default" there
            Alarms.kept(MainActivity.this).edit().putBoolean(ASKED, true).apply();
            runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTICES));
        }

        @JavascriptInterface
        public void settings() {
            runOnUiThread(() -> start(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())));
        }

        @JavascriptInterface
        public void alarms(String json) throws JSONException {
            Alarms.replace(MainActivity.this, json);
        }

        @JavascriptInterface
        public void trial(String json) throws JSONException {
            Alarms.trial(MainActivity.this, json);
        }

        @JavascriptInterface
        public void save(String name, String type, String base64) {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                saving = bytes;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (ActivityNotFoundException none) {
                    say(R.string.no_app);
                }
            });
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> getSystemService(PrintManager.class).print("SwasthyoID", web.createPrintDocumentAdapter("SwasthyoID"), null));
        }
    }
}
