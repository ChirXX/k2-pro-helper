package ee.home.k2prohelper;

/** Одна и та же печать или две разные? Те же правила, что samePrint() в www/js/core.js: менять вместе. */
final class PrintMatch {
    private PrintMatch() {}

    /** a — записанная раньше, b — новая с того же принтера и с тем же файлом. at/act — мс, dur — секунды, mm — пруток. */
    static boolean same(long aAt, double aDur, double aMm, long bAt, double bDur, double bMm, long bAct) {
        if (bAt - aAt < (bDur - 30) * 1000) return true; // вторая не успела бы напечататься после первой
        if (bAct > aAt) return false;                    // видели, как она шла уже после конца первой
        return Math.abs(aDur - bDur) <= 2 && (aMm <= 0 || bMm <= 0 || Math.abs(aMm - bMm) <= 50);
    }
}
