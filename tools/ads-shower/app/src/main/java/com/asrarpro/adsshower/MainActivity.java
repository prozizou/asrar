package com.asrarpro.adsshower;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.ResponseInfo;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;

import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.Locale;
import java.util.Random;

/**
 * Ads Shower : boucle de test chargement → affichage → récompense → fermeture → rechargement.
 *
 * Cet appareil est TOUJOURS déclaré « appareil de test » (identifiant haché calculé au démarrage) :
 * toutes les requêtes demandent des annonces de test, aucune impression n'est facturée.
 * Si le SDK ne confirme pas le mode test, la boucle refuse de démarrer.
 * « Ad Inspector » permet de choisir une source unique de médiation (single ad source test).
 */
public class MainActivity extends Activity {
    private static final String[] FORMATS = {"Récompensé", "Interstitiel avec récompense", "Interstitiel"};
    private static final String[] SOURCES = {"Blocs de test Google", "Blocs ASRAR « high »", "Blocs ASRAR par défaut"};
    private static final String GOOGLE = "ca-app-pub-3940256099942544/";
    private static final String ASRAR = "ca-app-pub-3895250961868134/";
    // [format][source] : test Google, ASRAR high, ASRAR défaut (mêmes blocs que AdUnitChain).
    private static final String[][] UNITS = {
        {GOOGLE + "5224354917", ASRAR + "2847200667", ASRAR + "9551701662"},
        {GOOGLE + "5354046379", ASRAR + "6939945186", ASRAR + "3047224257"},
        {GOOGLE + "1033173712", ASRAR + "6831813175", ASRAR + "7998946847"},
    };
    private static final long CLOSE_AFTER_REWARD_MS = 1_500;
    private static final long DISMISS_WATCHDOG_MS = 3_000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();
    private final SimpleDateFormat clock = new SimpleDateFormat("HH:mm:ss", Locale.FRANCE);

    private Spinner formatPicker, sourcePicker;
    private EditText minDelay, maxDelay;
    private CheckBox autoClose;
    private Button toggle, inspector;
    private TextView stats, log;
    private boolean running, sdkReady, testDevice;
    private boolean adShowing;
    private PowerManager.WakeLock screenLock;
    private int adGeneration;
    private int loads, shows, rewards, closed, failures, retry;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildUi();
        String hash = testDeviceHash();
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setTestDeviceIds(Collections.singletonList(hash)).build());
        append("Appareil de test : " + hash);
        append("Initialisation du SDK Google Mobile Ads…");
        MobileAds.initialize(this, status -> {
            sdkReady = true;
            testDevice = new AdRequest.Builder().build().isTestDevice(this);
            append(testDevice ? "SDK prêt. Mode test confirmé : annonces de test uniquement."
                : "Mode test NON confirmé : la boucle reste désactivée.");
        });
    }

    /** Identifiant d'appareil de test attendu par le SDK : MD5 de ANDROID_ID, en majuscules. */
    private String testDeviceHash() {
        String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        if (androidId == null) androidId = "emulator";
        try {
            byte[] digest = MessageDigest.getInstance("MD5").digest(androidId.getBytes());
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) hex.append(String.format(Locale.US, "%02X", b));
            return hex.toString();
        } catch (Exception e) { return ""; }
    }

    private void buildUi() {
        int pad = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("Ads Shower — mode test");
        title.setTextSize(22); title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        TextView note = new TextView(this);
        note.setText("Cet appareil est déclaré appareil de test : annonces de test uniquement, aucun revenu. "
            + "Ad Inspector permet de tester une seule source de médiation.");
        note.setPadding(0, dp(4), 0, dp(12));
        root.addView(note);

        root.addView(label("Format"));
        formatPicker = spinner(FORMATS);
        root.addView(formatPicker);
        root.addView(label("Blocs d'annonces"));
        sourcePicker = spinner(SOURCES);
        root.addView(sourcePicker);

        inspector = new Button(this);
        inspector.setText("Ad Inspector — source unique");
        inspector.setOnClickListener(v -> openInspector());
        root.addView(inspector);

        LinearLayout delays = new LinearLayout(this);
        delays.setOrientation(LinearLayout.HORIZONTAL);
        minDelay = numberField("3", "Délai min (s)");
        maxDelay = numberField("15", "Délai max (s)");
        delays.addView(minDelay, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        delays.addView(maxDelay, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(delays);

        autoClose = new CheckBox(this);
        autoClose.setText("Fermer la pub automatiquement une fois la récompense obtenue");
        autoClose.setChecked(true);
        root.addView(autoClose);

        toggle = new Button(this);
        toggle.setText("Démarrer");
        toggle.setOnClickListener(v -> { if (running) stop(); else start(); });
        root.addView(toggle);

        stats = new TextView(this);
        stats.setTypeface(Typeface.MONOSPACE);
        stats.setPadding(0, dp(8), 0, dp(8));
        root.addView(stats);
        refreshStats();

        ScrollView scroll = new ScrollView(this);
        log = new TextView(this);
        log.setTypeface(Typeface.MONOSPACE); log.setTextSize(12);
        scroll.addView(log);
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
    }

    private TextView label(String text) {
        TextView view = new TextView(this);
        view.setText(text); view.setTypeface(Typeface.DEFAULT_BOLD);
        view.setPadding(0, dp(8), 0, 0);
        return view;
    }

    private Spinner spinner(String[] items) {
        Spinner view = new Spinner(this);
        view.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, items));
        return view;
    }

    private EditText numberField(String value, String hint) {
        EditText field = new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_NUMBER);
        field.setText(value); field.setHint(hint);
        return field;
    }

    private void openInspector() {
        if (!sdkReady) { append("Patientez : SDK en cours d'initialisation."); return; }
        append("Ouverture d'Ad Inspector. Choisissez une source puis « Single ad source test ».");
        MobileAds.openAdInspector(this, error -> {
            if (error != null) append("Ad Inspector : " + error.getCode() + " — " + error.getMessage());
            else append("Ad Inspector fermé. Les prochaines pubs viennent de la source choisie, le cas échéant.");
        });
    }

    private void start() {
        if (!sdkReady) { append("Patientez : SDK en cours d'initialisation."); return; }
        if (!testDevice) { append("Refusé : cet appareil n'est pas confirmé comme appareil de test."); return; }
        running = true; retry = 0;
        keepScreenOn(true);
        toggle.setText("Arrêter");
        setInputsEnabled(false);
        append("Boucle démarrée : " + FORMATS[formatPicker.getSelectedItemPosition()]
            + " / " + SOURCES[sourcePicker.getSelectedItemPosition()]);
        loadNext();
    }

    private void stop() {
        running = false;
        handler.removeCallbacksAndMessages(null);
        keepScreenOn(false);
        toggle.setText("Démarrer");
        setInputsEnabled(true);
        append("Boucle arrêtée.");
    }

    private void setInputsEnabled(boolean enabled) {
        formatPicker.setEnabled(enabled); sourcePicker.setEnabled(enabled);
        minDelay.setEnabled(enabled); maxDelay.setEnabled(enabled); inspector.setEnabled(enabled);
    }

    /** Délai aléatoire (ms) entre les bornes saisies. */
    private long randomDelay() {
        int min = parse(minDelay, 3), max = parse(maxDelay, 15);
        if (max < min) { int t = min; min = max; max = t; }
        return (min + random.nextInt(max - min + 1)) * 1000L;
    }

    /** Après chaque récompense : délai min tiré dans [3;10] s, délai max dans [10;30] s. */
    private void varyDelays() {
        int min = 3 + random.nextInt(8);
        int max = 10 + random.nextInt(21);
        minDelay.setText(String.valueOf(min));
        maxDelay.setText(String.valueOf(max));
        append("Nouveaux délais : " + min + "–" + max + " s.");
    }

    private int parse(EditText field, int fallback) {
        try { return Math.max(0, Integer.parseInt(field.getText().toString().trim())); }
        catch (NumberFormatException e) { return fallback; }
    }

    private void loadNext() {
        if (!running) return;
        int format = formatPicker.getSelectedItemPosition();
        String unit = UNITS[format][sourcePicker.getSelectedItemPosition()];
        AdRequest request = new AdRequest.Builder().build();
        if (!request.isTestDevice(this)) { append("Mode test perdu : arrêt."); stop(); return; }
        append("Chargement de " + unit + "…");
        if (format == 0) {
            RewardedAd.load(this, unit, request, new RewardedAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull RewardedAd ad) {
                    onLoaded(ad.getResponseInfo());
                    ad.setFullScreenContentCallback(callback());
                    scheduleShow(() -> ad.show(MainActivity.this, item -> onReward(item.getAmount(), item.getType())));
                }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { onLoadFailed(error); }
            });
        } else if (format == 1) {
            RewardedInterstitialAd.load(this, unit, request, new RewardedInterstitialAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull RewardedInterstitialAd ad) {
                    onLoaded(ad.getResponseInfo());
                    ad.setFullScreenContentCallback(callback());
                    scheduleShow(() -> ad.show(MainActivity.this, item -> onReward(item.getAmount(), item.getType())));
                }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { onLoadFailed(error); }
            });
        } else {
            InterstitialAd.load(this, unit, request, new InterstitialAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull InterstitialAd ad) {
                    onLoaded(ad.getResponseInfo());
                    ad.setFullScreenContentCallback(callback());
                    scheduleShow(() -> ad.show(MainActivity.this));
                }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { onLoadFailed(error); }
            });
        }
    }

    private void onLoaded(ResponseInfo info) {
        loads++; retry = 0; refreshStats();
        String source = info != null && info.getLoadedAdapterResponseInfo() != null
            ? info.getLoadedAdapterResponseInfo().getAdSourceName() : "?";
        append("Pub détectée (source : " + source + ").");
    }

    private void scheduleShow(Runnable show) {
        long delay = randomDelay();
        append("Affichage dans " + delay / 1000 + " s.");
        handler.postDelayed(() -> { if (running) show.run(); }, delay);
    }

    private void onReward(int amount, String type) {
        rewards++; refreshStats();
        append("Récompense reçue : " + amount + " " + type + ".");
        varyDelays();
        if (!autoClose.isChecked()) { append("Fermez la pub avec la croix."); return; }
        int generation = adGeneration;
        handler.postDelayed(() -> forceClose(generation), CLOSE_AFTER_REWARD_MS);
    }

    /**
     * Le SDK n'offre pas de méthode pour fermer une pub : on ramène cette activité au premier plan
     * avec CLEAR_TOP, ce qui termine l'activité de la pub placée au-dessus dans la même tâche.
     */
    private void forceClose(int generation) {
        if (!adShowing || generation != adGeneration) return;
        append("Pub terminée : fermeture automatique.");
        startActivity(new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        // Si le SDK ne signale pas la fermeture, la boucle continue quand même.
        handler.postDelayed(() -> { if (adShowing && generation == adGeneration) onAdClosed("forcée"); }, DISMISS_WATCHDOG_MS);
    }

    private void onAdClosed(String how) {
        if (!adShowing) return;
        adShowing = false; adGeneration++; closed++; refreshStats();
        append("Pub fermée (" + how + ").");
        if (!running) return;
        long delay = randomDelay();
        append("Prochain chargement dans " + delay / 1000 + " s.");
        handler.postDelayed(this::loadNext, delay);
    }

    private void onLoadFailed(LoadAdError error) {
        failures++; refreshStats();
        long backoff = Math.min(60_000L, 5_000L << Math.min(retry++, 4));
        append("Échec du chargement (" + error.getCode() + " : " + error.getMessage() + "). Nouvel essai dans " + backoff / 1000 + " s.");
        handler.postDelayed(this::loadNext, backoff);
    }

    private FullScreenContentCallback callback() {
        return new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() {
                adShowing = true; shows++; refreshStats(); append("Pub affichée.");
            }
            @Override public void onAdDismissedFullScreenContent() { onAdClosed("SDK"); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                failures++; refreshStats();
                append("Échec de l'affichage (" + error.getCode() + " : " + error.getMessage() + ").");
                handler.postDelayed(MainActivity.this::loadNext, randomDelay());
            }
        };
    }

    private void refreshStats() {
        stats.setText("Chargées : " + loads + "   Affichées : " + shows + "   Fermées : " + closed
            + "\nRécompenses : " + rewards + "   Échecs : " + failures);
    }

    private void append(String line) {
        runOnUiThread(() -> log.append(clock.format(new Date()) + "  " + line + "\n"));
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    /**
     * Écran allumé pendant toute la boucle, y compris quand une pub (autre activité) est au premier
     * plan : drapeau de fenêtre pour Ads Shower + verrou d'éveil d'écran pour les pubs.
     */
    @SuppressWarnings("deprecation")
    private void keepScreenOn(boolean on) {
        if (on) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (screenLock == null) {
                PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
                screenLock = power.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK, "AdsShower:loop");
                screenLock.setReferenceCounted(false);
            }
            if (!screenLock.isHeld()) screenLock.acquire();
            append("Écran maintenu allumé pendant la boucle.");
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (screenLock != null && screenLock.isHeld()) screenLock.release();
        }
    }

    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        keepScreenOn(false);
        super.onDestroy();
    }
}
