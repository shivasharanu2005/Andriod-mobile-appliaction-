package com.nermind.caretaker;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneDialerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
