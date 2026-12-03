package com.asrarpro.adsshower;

import android.app.Activity;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.text.InputType;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.ResponseInfo;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Random;

/**
 * Ads Shower : boucle de test chargement → affichage → récompense → fermeture → rechargement.
 *
 * Uniquement les blocs de TEST officiels de Google (écrits en dur, non modifiables) :
 * aucune impression facturée, aucun revenu, sur n'importe quel appareil.
 * Le SDK ne permet pas de fermer une pub par programme : la fermeture se fait avec la croix.
 */
public class MainActivity extends Activity {
    private static final String[] FORMATS = {"Récompensé", "Interstitiel avec récompense", "Interstitiel"};
    private static final String[] TEST_UNITS = {
        "ca-app-pub-3940256099942544/5224354917",
        "ca-app-pub-3940256099942544/5354046379",
        "ca-app-pub-3940256099942544/1033173712",
    };

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();
    private final SimpleDateFormat clock = new SimpleDateFormat("HH:mm:ss", Locale.FRANCE);

    private Spinner formatPicker;
    private EditText minDelay, maxDelay;
    private Button toggle;
    private TextView stats, log;
    private boolean running, sdkReady;
    private int loads, shows, rewards, failures, retry;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        buildUi();
        append("Initialisation du SDK Google Mobile Ads…");
        MobileAds.initialize(this, status -> { sdkReady = true; append("SDK prêt (blocs de test Google)."); });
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
        note.setText("Pubs de test Google uniquement : aucun revenu. Fermez chaque pub avec la croix ; la suivante est chargée puis affichée après un délai aléatoire.");
        note.setPadding(0, dp(4), 0, dp(12));
        root.addView(note);

        formatPicker = new Spinner(this);
        formatPicker.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, FORMATS));
        root.addView(formatPicker);

        LinearLayout delays = new LinearLayout(this);
        delays.setOrientation(LinearLayout.HORIZONTAL);
        minDelay = numberField("3", "Délai min (s)");
        maxDelay = numberField("15", "Délai max (s)");
        delays.addView(minDelay, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        delays.addView(maxDelay, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(delays);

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

    private EditText numberField(String value, String hint) {
        EditText field = new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_NUMBER);
        field.setText(value); field.setHint(hint);
        return field;
    }

    private void start() {
        if (!sdkReady) { append("Patientez : SDK en cours d'initialisation."); return; }
        running = true; retry = 0;
        toggle.setText("Arrêter");
        setInputsEnabled(false);
        append("Boucle démarrée : " + FORMATS[formatPicker.getSelectedItemPosition()]);
        loadNext();
    }

    private void stop() {
        running = false;
        handler.removeCallbacksAndMessages(null);
        toggle.setText("Démarrer");
        setInputsEnabled(true);
        append("Boucle arrêtée.");
    }

    private void setInputsEnabled(boolean enabled) {
        formatPicker.setEnabled(enabled); minDelay.setEnabled(enabled); maxDelay.setEnabled(enabled);
    }

    /** Délai aléatoire (ms) entre les bornes saisies. */
    private long randomDelay() {
        int min = parse(minDelay, 3), max = parse(maxDelay, 15);
        if (max < min) { int t = min; min = max; max = t; }
        return (min + random.nextInt(max - min + 1)) * 1000L;
    }

    private int parse(EditText field, int fallback) {
        try { return Math.max(0, Integer.parseInt(field.getText().toString().trim())); }
        catch (NumberFormatException e) { return fallback; }
    }

    private void loadNext() {
        if (!running) return;
        int format = formatPicker.getSelectedItemPosition();
        String unit = TEST_UNITS[format];
        AdRequest request = new AdRequest.Builder().build();
        append("Chargement…");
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
        append("Récompense reçue : " + amount + " " + type + ". Fermez la pub.");
    }

    private void onLoadFailed(LoadAdError error) {
        failures++; refreshStats();
        long backoff = Math.min(60_000L, 5_000L << Math.min(retry++, 4));
        append("Échec du chargement (" + error.getCode() + " : " + error.getMessage() + "). Nouvel essai dans " + backoff / 1000 + " s.");
        handler.postDelayed(this::loadNext, backoff);
    }

    private FullScreenContentCallback callback() {
        return new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { shows++; refreshStats(); append("Pub affichée."); }
            @Override public void onAdDismissedFullScreenContent() {
                append("Pub fermée.");
                long delay = randomDelay();
                append("Prochain chargement dans " + delay / 1000 + " s.");
                handler.postDelayed(MainActivity.this::loadNext, delay);
            }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                failures++; refreshStats();
                append("Échec de l'affichage (" + error.getCode() + " : " + error.getMessage() + ").");
                handler.postDelayed(MainActivity.this::loadNext, randomDelay());
            }
        };
    }

    private void refreshStats() {
        stats.setText("Chargées : " + loads + "   Affichées : " + shows + "\nRécompenses : " + rewards + "   Échecs : " + failures);
    }

    private void append(String line) {
        runOnUiThread(() -> log.append(clock.format(new Date()) + "  " + line + "\n"));
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); super.onDestroy(); }
}
