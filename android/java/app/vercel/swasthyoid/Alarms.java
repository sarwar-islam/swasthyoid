package app.vercel.swasthyoid;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's own alarm at the times the page hands over (web/src/alarm.ts), with no internet and the app closed. Each is
 * {at: "08:00", title, body, path, later}: words the page has already chosen, so nothing here knows what a medicine is.
 * Only the next time is given to the phone; when it rings, the one after it is set.
 */
public final class Alarms extends BroadcastReceiver {
    private static final String CHANNEL = "alarm", LIST = "alarms", ITEM = "item";
    private static final String DUE = "due", AGAIN = "again", LATER = "later", QUIET = "quiet";
    private static final long RING_MS = 60_000, SNOOZE_MS = 10 * 60_000, TRIAL_MS = 10_000;
    private static final int TRIAL = 9999; // the notification of a trial, which has no time; the others are HHMM

    static SharedPreferences kept(Context c) {
        return c.getSharedPreferences("phone", Context.MODE_PRIVATE);
    }

    /** Replaces every alarm; an empty list ends them. Nothing is changed when one of them cannot be read. */
    static void replace(Context c, String json) throws JSONException {
        JSONArray list = new JSONArray(json);
        for (int i = 0; i < list.length(); i++) Times.next(list.getJSONObject(i).getString("at"), 0);
        kept(c).edit().putString(LIST, list.toString()).apply();
        if (list.length() == 0) notices(c).cancelAll();
        schedule(c, System.currentTimeMillis());
    }

    /** Rings once in ten seconds, so that the phone can be locked first. */
    static void trial(Context c, String json) throws JSONException {
        at(c, System.currentTimeMillis() + TRIAL_MS, AGAIN, new JSONObject(json).put("at", ""));
    }

    static NotificationManager notices(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, c.getString(R.string.channel), NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        m.createNotificationChannel(channel); // again with the same name: only the name can change, what the person set stays
        return m;
    }

    /** May an alarm be seen and heard? The person can close the whole app's notices, or only this kind. */
    static boolean allowed(Context c) {
        NotificationManager m = notices(c);
        return m.areNotificationsEnabled() && m.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static void schedule(Context c, long after) throws JSONException {
        JSONArray list = new JSONArray(kept(c).getString(LIST, "[]"));
        JSONObject first = null;
        long when = Long.MAX_VALUE;
        for (int i = 0; i < list.length(); i++) {
            long next = Times.next(list.getJSONObject(i).getString("at"), after);
            if (next < when) {
                when = next;
                first = list.getJSONObject(i);
            }
        }
        if (first == null) c.getSystemService(AlarmManager.class).cancel(pending(c, DUE, null));
        else at(c, when, DUE, first);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        try {
            String action = String.valueOf(i.getAction());
            if (!i.hasExtra(ITEM)) { // the phone was started, its clock was set, or the app was updated
                schedule(c, System.currentTimeMillis());
                return;
            }
            JSONObject item = new JSONObject(i.getStringExtra(ITEM));
            long now = System.currentTimeMillis();
            switch (action) {
                case DUE:
                    schedule(c, now); // first, so that nothing below can end the row
                    ring(c, item, now);
                    break;
                case AGAIN:
                    if (wanted(c, item)) ring(c, item, now);
                    break;
                case LATER:
                    notices(c).cancel(id(item));
                    at(c, now + SNOOZE_MS, AGAIN, item);
                    break;
                case QUIET: // stays on the screen, but no longer rings
                    for (StatusBarNotification n : notices(c).getActiveNotifications())
                        if (n.getId() == id(item)) notices(c).notify(id(item), notice(c, item, false));
                    break;
                default:
            }
        } catch (JSONException broken) {
            throw new IllegalStateException(broken); // only what replace() and trial() have read is ever kept
        }
    }

    private static void ring(Context c, JSONObject item, long now) throws JSONException {
        notices(c).notify(id(item), notice(c, item, true));
        at(c, now + RING_MS, QUIET, item);
    }

    /** Still in the list? One put off for ten minutes may have been stopped, or its owner signed out, since. */
    private static boolean wanted(Context c, JSONObject item) throws JSONException {
        if (id(item) == TRIAL) return true;
        JSONArray list = new JSONArray(kept(c).getString(LIST, "[]"));
        for (int i = 0; i < list.length(); i++) if (list.getJSONObject(i).getString("at").equals(item.getString("at"))) return true;
        return false;
    }

    private static Notification notice(Context c, JSONObject item, boolean ringing) throws JSONException {
        Intent open = new Intent(c, MainActivity.class).putExtra(MainActivity.PATH, item.getString("path")).setData(Uri.parse("open:" + id(item)));
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.river))
            .setContentTitle(item.getString("title")).setContentText(item.getString("body"))
            .setStyle(new Notification.BigTextStyle().bigText(item.getString("body")))
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC) // a name is in the words only when the patient chose to see it on a locked screen
            .setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .addAction(new Notification.Action.Builder(null, item.getString("later"), pending(c, LATER, item)).build())
            .setAutoCancel(true).setOnlyAlertOnce(!ringing).build();
        if (ringing) n.flags |= Notification.FLAG_INSISTENT; // over and over until it is seen to, or QUIET comes
        return n;
    }

    private static int id(JSONObject item) throws JSONException {
        String at = item.getString("at");
        return at.isEmpty() ? TRIAL : Integer.parseInt(at.replace(":", ""));
    }

    private static void at(Context c, long when, String action, JSONObject item) throws JSONException {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        PendingIntent ring = pending(c, action, item);
        // on Android 12 the person can take the exact time away in the settings: then it comes when the phone next wakes
        if (Build.VERSION.SDK_INT >= 31 && !m.canScheduleExactAlarms()) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, ring);
        else m.setAlarmClock(new AlarmManager.AlarmClockInfo(when, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)), ring);
    }

    /** DUE is one for the whole list, so that setting it again replaces it; the others are one for each time. */
    private static PendingIntent pending(Context c, String action, JSONObject item) {
        Intent i = new Intent(c, Alarms.class).setAction(action);
        try {
            if (item != null) i.putExtra(ITEM, item.toString());
            if (!action.equals(DUE)) i.setData(Uri.parse("alarm:" + id(item)));
        } catch (JSONException broken) {
            throw new IllegalStateException(broken);
        }
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
