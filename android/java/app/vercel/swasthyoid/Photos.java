package app.vercel.swasthyoid;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Where the camera puts a page's photo: in this app's own cache, not in the gallery. Only an app handed the address can use it. */
public final class Photos extends ContentProvider {
    static Uri fresh() {
        return Uri.parse("content://app.vercel.swasthyoid.photos/" + System.currentTimeMillis());
    }

    static File file(Context c, Uri uri) {
        String name = String.valueOf(uri.getLastPathSegment());
        if (!name.matches("\\d{1,19}")) throw new IllegalArgumentException("not a photo");
        return new File(c.getCacheDir(), "photo-" + name + ".jpg");
    }

    static void clear(Context c) {
        File[] old = c.getCacheDir().listFiles((dir, name) -> name.startsWith("photo-"));
        if (old != null) for (File f : old) f.delete();
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(getContext(), uri), ParcelFileDescriptor.parseMode(mode));
    }

    @Override
    public String getType(Uri uri) {
        return "image/jpeg";
    }

    @Override
    public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        File f = file(getContext(), uri);
        String[] asked = columns != null ? columns : new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        Object[] row = new Object[asked.length];
        for (int i = 0; i < asked.length; i++) row[i] = asked[i].equals(OpenableColumns.DISPLAY_NAME) ? f.getName() : asked[i].equals(OpenableColumns.SIZE) ? f.length() : null;
        MatrixCursor answer = new MatrixCursor(asked, 1);
        answer.addRow(row);
        return answer;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String where, String[] args) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri uri, ContentValues values, String where, String[] args) {
        throw new UnsupportedOperationException();
    }
}
