package com.nermind.patient;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneDialerPlugin.class);
        registerPlugin(ReminderDeviceSettingsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
