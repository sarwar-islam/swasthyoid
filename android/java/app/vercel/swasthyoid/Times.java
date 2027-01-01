package app.vercel.swasthyoid;

import java.util.Calendar;
import java.util.TimeZone;

/** When "HH:MM" comes next. The times are Bangladesh's, as on the server, wherever the phone is. No Android in here: build.ps1 runs main(). */
final class Times {
    private static final TimeZone BD = TimeZone.getTimeZone("Asia/Dhaka");

    private Times() {}

    /** The first moment strictly after `after` (milliseconds) at which the clock shows `at`. */
    static long next(String at, long after) {
        if (!at.matches("([01]\\d|2[0-3]):[0-5]\\d")) throw new IllegalArgumentException("not a time");
        Calendar day = Calendar.getInstance(BD);
        day.setTimeInMillis(after);
        day.set(Calendar.HOUR_OF_DAY, Integer.parseInt(at.substring(0, 2)));
        day.set(Calendar.MINUTE, Integer.parseInt(at.substring(3)));
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        if (day.getTimeInMillis() <= after) day.add(Calendar.DAY_OF_MONTH, 1);
        return day.getTimeInMillis();
    }

    private static void check(String at, String after, String want) {
        long got = next(at, java.time.Instant.parse(after).toEpochMilli());
        if (got != java.time.Instant.parse(want).toEpochMilli()) throw new AssertionError(at + " after " + after + ": " + java.time.Instant.ofEpochMilli(got));
    }

    public static void main(String[] args) {
        check("08:00", "2027-01-01T01:59:59Z", "2027-01-01T02:00:00Z"); // 07:59:59 in Dhaka: today
        check("08:00", "2027-01-01T02:00:00Z", "2027-01-02T02:00:00Z"); // it has just rung: tomorrow, not again
        check("00:10", "2027-01-31T17:00:00Z", "2027-01-31T18:10:00Z"); // over midnight and the end of a month
        check("23:59", "2027-12-31T17:59:30Z", "2028-01-01T17:59:00Z");
        for (String bad : new String[] {"24:00", "8:00", "08:60", ""}) {
            try {
                next(bad, 0);
            } catch (IllegalArgumentException refused) {
                continue;
            }
            throw new AssertionError("taken as a time: " + bad);
        }
        System.out.println("times ok");
    }
}
