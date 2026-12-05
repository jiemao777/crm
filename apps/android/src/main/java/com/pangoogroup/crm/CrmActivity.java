package com.pangoogroup.crm;

import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

public final class CrmActivity extends LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        Uri workspace = Uri.parse(getMetadata().defaultUrl);
        Uri destination = getIntent().getData();
        if (Uri.withAppendedPath(workspace, "mail").equals(destination)
                || Uri.withAppendedPath(workspace, "companies").equals(destination)) {
            return destination;
        }
        return workspace;
    }
}
