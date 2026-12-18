#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(DemoBodyScan, NSObject)
RCT_EXTERN_METHOD(scan:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(scanWithMode:(NSString *)mode resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
