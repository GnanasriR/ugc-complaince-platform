package com.ugc.notification.service;

import com.ugc.notification.entity.NotificationEntity;
import com.ugc.notification.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;

    public List<NotificationEntity> getNotificationsByRole(String role) {
        return notificationRepository.findByRoleOrderByCreatedAtDesc(normalizeRole(role));
    }

    public NotificationEntity createNotification(NotificationEntity notification) {
        if (notification.getId() == null || notification.getId().isBlank()) {
            notification.setId("NTF-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        }
        notification.setRole(normalizeRole(notification.getRole()));
        if (notification.getUnread() == null) {
            notification.setUnread(true);
        }
        if (notification.getTimeAgo() == null || notification.getTimeAgo().isBlank()) {
            notification.setTimeAgo("Just now");
        }
        if (notification.getCreatedAt() == null) {
            notification.setCreatedAt(LocalDateTime.now());
        }
        return notificationRepository.save(notification);
    }

    public NotificationEntity markAsRead(String id) {
        NotificationEntity notification = notificationRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Notification not found: " + id));
        notification.setUnread(false);
        return notificationRepository.save(notification);
    }

    public List<NotificationEntity> markAllAsRead(String role) {
        List<NotificationEntity> items = notificationRepository.findByRoleOrderByCreatedAtDesc(normalizeRole(role));
        for (NotificationEntity n : items) {
            n.setUnread(false);
        }
        return notificationRepository.saveAll(items);
    }

    public void deleteNotification(String id) {
        notificationRepository.deleteById(id);
    }

    private String normalizeRole(String role) {
        if (role == null || role.isBlank()) return "INSTITUTION";
        String upper = role.trim().toUpperCase();
        return upper.contains("UGC") ? "UGC" : "INSTITUTION";
    }
}
