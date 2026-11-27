import {
  Camera,
  CameraPosition,
  DataCaptureContext,
  DataCaptureView,
  FrameSourceState
} from '@scandit/web-datacapture-core';
import {
  BarcodeCapture,
  BarcodeCaptureSettings,
  Symbology,
  barcodeCaptureLoader
} from '@scandit/web-datacapture-barcode';

export async function createScanner(reader, licenseKey, onScan, onError) {
  const context = await DataCaptureContext.forLicenseKey(licenseKey, {
    libraryLocation: 'https://cdn.jsdelivr.net/npm/@scandit/web-datacapture-barcode@8.7.2/sdc-lib/',
    moduleLoaders: [barcodeCaptureLoader()]
  }).catch(() => {
    throw new Error('Scandit を初期化できません。Web ライセンスと通信状態を確認してください');
  });
  let sdkError;
  context.addListener({
    didChangeStatus(_, status) {
      if (status.code === 0 || status.isValid) {
        sdkError = undefined;
        return;
      }
      sdkError = status.code === 1032
        ? 'Safari のサイト設定でカメラへのアクセスを許可してください'
        : 'Scandit が利用できません。ライセンスと通信状態を確認してください (コード ' + status.code + ')';
      onError(sdkError);
    }
  });
  const camera = Camera.pickBestGuessForPosition(CameraPosition.WorldFacing);
  if (!camera) throw new Error('利用可能な背面カメラが見つかりません');
  await camera.applySettings(BarcodeCapture.recommendedCameraSettings);
  await context.setFrameSource(camera);

  const settings = new BarcodeCaptureSettings();
  settings.enableSymbologies([Symbology.EAN13UPCA, Symbology.EAN8, Symbology.UPCE]);
  settings.codeDuplicateFilter = 0;

  const capture = await BarcodeCapture.forContext(context, settings);
  await capture.setEnabled(false);
  const view = await DataCaptureView.forContext(context);
  view.connectToElement(reader);

  capture.addListener({
    didScan(_, session) {
      const barcode = session.newlyRecognizedBarcode;
      if (!barcode || typeof barcode.data !== 'string') return;

      const { data, symbology } = barcode;
      switch (symbology) {
        case Symbology.EAN13UPCA:
          // Scandit stores UPC-A as EAN-13 with a leading zero by default.
          if (/^0\d{12}$/.test(data)) onScan(data.slice(1), 'UPC-A');
          else if (/^\d{12,13}$/.test(data)) onScan(data, data.length === 12 ? 'UPC-A' : 'EAN-13');
          break;
        case Symbology.EAN8:
          onScan(data, 'EAN-8');
          break;
        case Symbology.UPCE:
          onScan(data, 'UPC-E');
          break;
      }
    }
  });

  return {
    async start() {
      await camera.switchToDesiredState(FrameSourceState.On);
      await capture.setEnabled(true);
      if (sdkError) throw new Error(sdkError);
    },
    async stop() {
      try {
        await capture.setEnabled(false);
      } finally {
        await camera.switchToDesiredState(FrameSourceState.Off);
      }
    }
  };
}
