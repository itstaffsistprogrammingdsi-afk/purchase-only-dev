package id.dsi.purchaseoffline;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private boolean backPending = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhotoBackupPlugin.class);
        registerPlugin(BackupFilePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (backPending) return;
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    finish();
                    return;
                }

                backPending = true;
                webView.evaluateJavascript(
                    "(function(){try{return window.__purchaseHandleBack ? window.__purchaseHandleBack() : false;}catch(e){return false;}})()",
                    result -> {
                        backPending = false;
                        String value = result == null ? "" : result.replace("\"", "").trim();
                        if ("true".equals(value)) return;
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                    }
                );
            }
        });
    }
}
