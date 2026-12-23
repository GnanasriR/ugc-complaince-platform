package com.ugc.notification.controller;

import com.ugc.notification.entity.NotificationEntity;
import com.ugc.notification.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/notifications")
@CrossOrigin(originPatterns = "*", allowedHeaders = "*", allowCredentials = "true")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public ResponseEntity<List<NotificationEntity>> getNotifications(@RequestParam(name = "role", defaultValue = "INSTITUTION") String role) {
        return ResponseEntity.ok(notificationService.getNotificationsByRole(role));
    }

    @PostMapping
    public ResponseEntity<NotificationEntity> createNotification(@RequestBody NotificationEntity notification) {
        return ResponseEntity.ok(notificationService.createNotification(notification));
    }

    @PatchMapping("/{id}/read")
    public ResponseEntity<NotificationEntity> markAsRead(@PathVariable("id") String id) {
        return ResponseEntity.ok(notificationService.markAsRead(id));
    }

    @PatchMapping("/read-all")
    public ResponseEntity<List<NotificationEntity>> markAllAsRead(@RequestParam(name = "role", defaultValue = "INSTITUTION") String role) {
        return ResponseEntity.ok(notificationService.markAllAsRead(role));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteNotification(@PathVariable("id") String id) {
        notificationService.deleteNotification(id);
        return ResponseEntity.noContent().build();
    }
}
